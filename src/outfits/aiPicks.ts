/**
 * The Gemini outfit-picks experiment: what the app sends and what comes back, checked the same way on both sides.
 * Shared by the app (src/outfits/smart.ts) and the Worker (worker/index.ts), so keep it free of browser-only
 * and Worker-only APIs.
 *
 * Gemini never builds an outfit. The rules send a shortlist of valid outfits, best first, and Gemini only
 * reorders them, so a bad answer can change the order but never break a rule.
 */
import type { Category, Occasion, Warmth, Weather } from '../db';
import { CATEGORIES, COLOR_NAMES, OCCASIONS, WARMTH, WEATHERS } from '../tags';

export const MAX_ITEMS = 120;
export const MIN_CANDIDATES = 3;
export const MAX_CANDIDATES = 15;
export const MAX_OUTFIT_ITEMS = 8;
export const MAX_TASTE = 10;
export const MAX_PICKS = 6;
export const MAX_NAME = 40;
/** Gemini is asked for 120 characters; a little slack before cutting. */
export const MAX_WHY = 140;
export const MAX_BODY_BYTES = 24 * 1024;

/** An item as Gemini sees it: a short alias instead of the UUID, and text only. */
export interface AiItem {
  id: string; // "i1", "i2", …
  name: string;
  category: Category;
  color: string; // a preset color name, or "Custom"
  warmth: Warmth;
  occasions: Occasion[];
  rainSafe: boolean;
}

export interface PickPayload {
  request: { occasion: Occasion; weather: Weather; colorPref?: string };
  items: AiItem[];
  /** Valid outfits from the rules, best first. */
  candidates: { id: string; items: string[] }[]; // "c1", "c2", …
  /** Item groups from recent 👍 and 👎, latest first. */
  taste: { liked: string[][]; disliked: string[][] };
}

export interface Pick {
  id: string; // a candidate id
  why: string;
}

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const COLORS = [...COLOR_NAMES, 'Custom'];
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const oneOf = <T extends string>(list: readonly T[], x: unknown): x is T => typeof x === 'string' && list.includes(x as T);

/** One line of plain text: no line breaks or table pipes (names go into the prompt), spaces collapsed. */
export function oneLine(s: string, max: number): string {
  const t = s.replace(/[\u0000-\u001f\u007f|]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

class Bad extends Error {}
function need(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Bad(msg);
}

/** Checks an untrusted request body and returns a clean copy. Anything malformed is an error (the Worker's 400). */
export function validatePayload(raw: unknown): Checked<PickPayload> {
  try {
    need(isObj(raw), 'Body must be an object');
    const r = raw.request;
    need(isObj(r), 'request is missing');
    need(oneOf(OCCASIONS, r.occasion), 'request.occasion is not valid');
    need(oneOf(WEATHERS, r.weather), 'request.weather is not valid');
    need(r.colorPref == null || oneOf(COLOR_NAMES, r.colorPref), 'request.colorPref is not valid');
    const request: PickPayload['request'] = { occasion: r.occasion, weather: r.weather };
    if (r.colorPref != null) request.colorPref = r.colorPref as string;

    need(Array.isArray(raw.items) && raw.items.length >= 1 && raw.items.length <= MAX_ITEMS, `items must hold 1 to ${MAX_ITEMS} items`);
    const itemIds = new Set<string>();
    const items = raw.items.map((x, n): AiItem => {
      const at = `items[${n}]`;
      need(isObj(x), `${at} is not an object`);
      need(typeof x.id === 'string' && /^i\d{1,3}$/.test(x.id) && !itemIds.has(x.id), `${at}.id is not a new item alias`);
      itemIds.add(x.id);
      need(typeof x.name === 'string', `${at}.name is missing`);
      need(oneOf(CATEGORIES, x.category), `${at}.category is not valid`);
      need(oneOf(COLORS, x.color), `${at}.color is not valid`);
      need(oneOf(WARMTH, x.warmth), `${at}.warmth is not valid`);
      need(Array.isArray(x.occasions) && x.occasions.every((o) => oneOf(OCCASIONS, o)), `${at}.occasions is not valid`);
      need(typeof x.rainSafe === 'boolean', `${at}.rainSafe is not valid`);
      return {
        id: x.id,
        name: oneLine(x.name, MAX_NAME) || 'Item',
        category: x.category,
        color: x.color,
        warmth: x.warmth,
        occasions: [...new Set(x.occasions as Occasion[])],
        rainSafe: x.rainSafe,
      };
    });

    const group = (x: unknown, at: string, min: number) => {
      need(
        Array.isArray(x) && x.length >= min && x.length <= MAX_OUTFIT_ITEMS && new Set(x).size === x.length,
        `${at} must list ${min} to ${MAX_OUTFIT_ITEMS} different items`,
      );
      need(x.every((id) => typeof id === 'string' && itemIds.has(id)), `${at} names an item that isn't in items`);
      return [...(x as string[])];
    };

    need(
      Array.isArray(raw.candidates) && raw.candidates.length >= MIN_CANDIDATES && raw.candidates.length <= MAX_CANDIDATES,
      `candidates must hold ${MIN_CANDIDATES} to ${MAX_CANDIDATES} outfits`,
    );
    const candIds = new Set<string>();
    const candidates = raw.candidates.map((c, n) => {
      const at = `candidates[${n}]`;
      need(isObj(c), `${at} is not an object`);
      need(typeof c.id === 'string' && /^c\d{1,2}$/.test(c.id) && !candIds.has(c.id), `${at}.id is not a new outfit alias`);
      candIds.add(c.id);
      return { id: c.id, items: group(c.items, `${at}.items`, 1) };
    });

    const t = raw.taste ?? { liked: [], disliked: [] };
    need(isObj(t), 'taste is not an object');
    const votes = (x: unknown, at: string) => {
      need(Array.isArray(x ?? []) && ((x ?? []) as unknown[]).length <= MAX_TASTE, `${at} must hold at most ${MAX_TASTE} outfits`);
      return ((x ?? []) as unknown[]).map((g, n) => group(g, `${at}[${n}]`, 2));
    };
    const taste = { liked: votes(t.liked, 'taste.liked'), disliked: votes(t.disliked, 'taste.disliked') };

    return { ok: true, value: { request, items, candidates, taste } };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: e.message };
    throw e;
  }
}

/**
 * Turns Gemini's untrusted reply into picks: only ids from `candidateIds`, no repeats, at most MAX_PICKS,
 * each "why" one short line. May return an empty list.
 */
export function validatePicks(raw: unknown, candidateIds: Iterable<string>): Pick[] {
  const allowed = new Set(candidateIds);
  const list = isObj(raw) && Array.isArray(raw.picks) ? raw.picks : [];
  const seen = new Set<string>();
  const picks: Pick[] = [];
  for (const p of list) {
    if (!isObj(p) || typeof p.id !== 'string' || !allowed.has(p.id) || seen.has(p.id)) continue;
    seen.add(p.id);
    picks.push({ id: p.id, why: typeof p.why === 'string' ? oneLine(p.why, MAX_WHY) : '' });
    if (picks.length === MAX_PICKS) break;
  }
  return picks;
}

/** Lowercase words with plurals folded, so "Ankle boots" also matches "ankle boot". */
const words = (s: string) =>
  (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => w.replace(/(ss|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1'));

/** An item as it reads in a sentence: "White Sneakers", or just "Sneakers" for a custom color. */
export const itemLabel = (i: AiItem) => (i.color === 'Custom' ? i.name : `${i.color} ${i.name}`);

/**
 * Whether a "why" could be about this outfit: false when it names a closet item the outfit doesn't have, by name
 * ("cocktail dress") or by color and name ("pink sneakers" when these are white). Gemini sometimes puts one outfit's
 * sentence on another. Looser wording that names no item passes.
 */
export function whyFits(why: string, outfit: string[], items: AiItem[]): boolean {
  const said = ` ${words(why).join(' ')} `;
  const own = items.filter((i) => outfit.includes(i.id)).map((i) => new Set(words(itemLabel(i))));
  return items.every((i) =>
    [i.name, itemLabel(i)].every((label) => {
      const w = words(label);
      if (!w.length || !said.includes(` ${w.join(' ')} `)) return true;
      // "Skirt" is fine for an outfit with a "Midi skirt".
      return own.some((o) => w.every((x) => o.has(x)));
    }),
  );
}
