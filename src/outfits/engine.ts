/**
 * Outfit suggestions from plain rules: score every outfit and deal the best few as a deck. No AI.
 * Pure functions: everything comes in as arguments, so tests can use a seeded random number generator.
 */
import type { Item, Occasion, Slot, Warmth, Weather } from '../db';

export interface Request {
  occasion: Occasion;
  weather: Weather;
  /** A preset color name. Ranks matching outfits higher but never hides the rest. */
  colorPref?: string;
}

export interface History {
  feedback: { itemIds: string[]; vote: 1 | -1 }[];
  neverPair: { a: string; b: string }[];
  /** Outfits suggested or saved recently. Sharing pieces with these scores lower. */
  recent: string[][];
  /** Saved outfits. Never suggested again. */
  saved?: string[][];
}

export interface Suggestion {
  itemIds: string[];
  /** Top above bottom, or a one-piece: the middle of the collage. */
  main: Item[];
  /** Jacket, accessories and shoes: the side of the collage. */
  side: Item[];
  /** Plain-language reasons and warnings, shown under the collage. */
  notes: string[];
}

/** The deck: the highest-scoring outfits, best first. */
export type Result = { ok: true; deck: Suggestion[] } | { ok: false; message: string };

export type Rng = () => number;

/** Small seeded random number generator (mulberry32), so tests are repeatable. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NEUTRALS = new Set(['Black', 'White', 'Grey', 'Beige', 'Brown']);
const MAX_CANDIDATES = 1500;
/** How many outfits a deck holds. */
export const DECK_SIZE = 3;

/** Shown when the closet makes outfits, just none for the chosen occasion. */
export const NO_OCCASION_OUTFITS = 'There are no outfits in your closet that fit this occasion. Try adding more clothes!';

/**
 * Warmth stacks: every piece an outfit wears adds its points, so layers turn a summer outfit into a winter one.
 * A tee and a mini skirt with sneakers is 1 (hot); add a heavy jacket and fleece tights and it's 5 (cold).
 * Light pieces add nothing. Accessories don't count.
 */
export const WARMTH_POINTS: Record<Warmth, number> = { light: 0, medium: 1, heavy: 2 };

/** The total warmth each weather wants. An outfit fits from min to max, and scores best at ideal. */
export const WARMTH_RANGE: Record<Weather, { min: number; ideal: number; max: number }> = {
  hot: { min: 0, ideal: 0, max: 2 },
  mild: { min: 1, ideal: 3, max: 5 },
  rain: { min: 1, ideal: 3, max: 5 },
  cold: { min: 5, ideal: 6, max: Infinity },
};

const points = (i: Item) => WARMTH_POINTS[i.warmth ?? 'medium'];

/** An outfit's stacked warmth: the sum of its pieces' points, accessories left out. */
export function warmthOf(outfit: Item[]): number {
  return outfit.reduce((sum, i) => sum + (i.slot === 'accessory' ? 0 : points(i)), 0);
}

/**
 * How far an outfit's warmth is outside the weather's range: 0 when it fits.
 * Hot weather also rules out any heavy piece, however light the rest is: fleece tights don't belong in a heatwave.
 */
function warmthGap(outfit: Item[], weather: Weather): number {
  const w = warmthOf(outfit);
  const r = WARMTH_RANGE[weather];
  const heavy = weather === 'hot' ? outfit.filter((i) => i.slot !== 'accessory' && i.warmth === 'heavy').length : 0;
  return (w < r.min ? r.min - w : w > r.max ? w - r.max : 0) + heavy;
}

/** Jackets and hosiery: optional layers, worn only when they help. */
const isLayer = (i: Item) => i.slot === 'outer' || i.slot === 'hosiery';

type Pool = Record<Slot, Item[]>;

function pools(items: Item[]): Pool {
  const p: Pool = { top: [], bottom: [], onepiece: [], shoes: [], outer: [], hosiery: [], accessory: [] };
  for (const i of items) if (i.slot && i.category) p[i.slot].push(i);
  return p;
}

/**
 * The top outfits for a request, best first, as a deck of up to `size` cards.
 * Every piece fits the occasion (accessories excepted), and the outfit's stacked warmth fits the weather when the
 * closet allows it. Saved outfits are left out, and no two cards have the same clothes.
 * Randomness only breaks exact score ties, picks accessories and samples very large closets.
 */
export function suggest(items: Item[], req: Request, history: History, rng: Rng = Math.random, size = DECK_SIZE): Result {
  const all = pools(items);
  const missing = missingPieces(all);
  if (missing) return { ok: false, message: missing };

  // Only pieces for the chosen occasion. Accessories go with anything.
  const pool = pools(items.filter((i) => i.occasions.includes(req.occasion) || i.slot === 'accessory'));
  if (missingPieces(pool)) return { ok: false, message: NO_OCCASION_OUTFITS };

  const never = new Set(history.neverPair.map((p) => `${p.a}|${p.b}`));
  const banned = (ids: string[]) => {
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const [a, b] = ids[i] < ids[j] ? [ids[i], ids[j]] : [ids[j], ids[i]];
        if (never.has(`${a}|${b}`)) return true;
      }
    return false;
  };

  // Layers are optional: up to one jacket (never when hot) and one hosiery piece. Scoring decides if they help.
  const outerChoices: (Item | null)[] = req.weather === 'hot' ? [null] : [null, ...pool.outer];
  const hosieryChoices: (Item | null)[] = [null, ...pool.hosiery];
  const bases: Item[][] = [...pool.top.flatMap((t) => pool.bottom.map((b) => [t, b])), ...pool.onepiece.map((o) => [o])];
  const total = bases.length * pool.shoes.length * outerChoices.length * hosieryChoices.length;

  const candidates: Item[][] = [];
  const add = (base: Item[], shoe: Item, outer: Item | null, hosiery: Item | null) => {
    const c = [...base, ...(hosiery ? [hosiery] : []), ...(outer ? [outer] : []), shoe];
    if (!banned(c.map((i) => i.id))) candidates.push(c);
  };
  if (total <= MAX_CANDIDATES) {
    for (const base of bases)
      for (const shoe of pool.shoes)
        for (const outer of outerChoices) for (const hosiery of hosieryChoices) add(base, shoe, outer, hosiery);
  } else {
    for (let n = 0; n < MAX_CANDIDATES; n++)
      add(pick(bases, rng), pick(pool.shoes, rng), pick(outerChoices, rng), pick(hosieryChoices, rng));
  }
  if (!candidates.length) {
    return { ok: false, message: 'Every outfit includes a “never pair” combination. Add more clothes or remove a rule.' };
  }

  // Saved outfits never come back. Accessories don't make an outfit new.
  const key = coreKey(items);
  const saved = new Set((history.saved ?? []).map(key));
  const unsaved = candidates.filter((c) => !saved.has(key(c.map((i) => i.id))));
  if (!unsaved.length) {
    return {
      ok: false,
      message: 'You’ve saved every outfit your closet makes for these choices. Add more clothes or change the weather or occasion.',
    };
  }

  // Outfits warm enough (and not too warm) for the weather. If none are, the closest ones, with a note saying so.
  const fitting = unsaved.filter((c) => warmthGap(c, req.weather) === 0);
  const choices = fitting.length ? fitting : unsaved;

  // Highest scores first; a random tiebreak keeps equal outfits from always coming in the same order.
  const ranked = choices
    .map((c) => ({ c, s: score(c, req, history), tie: rng() }))
    .sort((x, y) => y.s - x.s || x.tie - y.tie);
  const picked: Item[][] = [];
  const keys = new Set<string>();
  for (const { c } of ranked) {
    const k = key(c.map((i) => i.id));
    if (keys.has(k)) continue; // a sampled closet can draw the same outfit twice
    keys.add(k);
    picked.push(c);
    if (picked.length === size) break;
  }

  const deck = picked.map((chosen) => {
    const outfit = [...chosen, ...pickAccessories(pool.accessory, chosen, banned, rng)];
    const { main, side } = arrange(outfit);
    return { itemIds: [...main, ...side].map((i) => i.id), main, side, notes: notes(outfit, req, all) };
  });
  return { ok: true, deck };
}

/**
 * An outfit's identity for repeat checks: its clothes, sorted, without accessories.
 * The same clothes with different jewelry count as the same outfit.
 */
export function coreKey(items: Item[]) {
  const accessory = new Set(items.filter((i) => i.slot === 'accessory').map((i) => i.id));
  return (ids: string[]) => ids.filter((id) => !accessory.has(id)).sort().join('|');
}

/** What the closet still needs before any outfit is possible, or null. */
function missingPieces(p: Pool): string | null {
  const hasBase = (p.top.length && p.bottom.length) || p.onepiece.length;
  const needs = [
    !hasBase && (p.top.length ? 'bottoms' : p.bottom.length ? 'a top' : 'a top and bottoms, or a dress'),
    !p.shoes.length && 'shoes',
  ].filter(Boolean);
  return needs.length ? `Add ${needs.join(' and ')} to your closet to get outfits.` : null;
}

function score(c: Item[], req: Request, h: History): number {
  let s = 0;
  // Weather: stacked warmth close to the weather's ideal; outside its range costs much more.
  const w = warmthOf(c);
  s += 3 - 0.25 * Math.abs(w - WARMTH_RANGE[req.weather].ideal) - 1.5 * warmthGap(c, req.weather);
  if (req.weather === 'rain') s += 0.5 * c.filter((i) => i.rainSafe).length;
  // A layer that adds no warmth is just clutter.
  s -= 0.3 * c.filter((i) => isLayer(i) && points(i) === 0).length;

  // Color harmony: neutrals go with anything; one or two accent colors look intentional, three or more clash.
  const accents = new Set(c.map((i) => i.colorName ?? 'Custom').filter((n) => !NEUTRALS.has(n))).size;
  s += accents === 0 ? 0.6 : accents === 1 ? 1 : accents === 2 ? 0.5 : -0.8;

  // Color preference: rank first, never filter.
  if (req.colorPref) {
    const n = c.filter((i) => i.colorName === req.colorPref).length;
    if (n) s += 2 + 0.3 * (n - 1);
  }

  // Thumbs history: pairs from liked outfits score up, from disliked ones down.
  const ids = c.map((i) => i.id);
  for (const f of h.feedback) {
    const shared = ids.filter((id) => f.itemIds.includes(id)).length;
    if (shared >= 2) s += 0.4 * f.vote * (shared - 1);
  }

  // Recent repeats.
  for (const r of h.recent) {
    const shared = ids.filter((id) => r.includes(id)).length;
    if (shared === ids.length) s -= 3;
    else if (shared >= 2) s -= 0.5 * (shared - 1);
  }
  return s;
}

/** 0 to 2 accessories, never required. */
function pickAccessories(list: Item[], outfit: Item[], banned: (ids: string[]) => boolean, rng: Rng): Item[] {
  const want = Math.min(list.length, rng() < 0.3 ? 0 : rng() < 0.6 ? 1 : 2);
  const left = [...list];
  const chosen: Item[] = [];
  while (chosen.length < want && left.length) {
    const a = left.splice(Math.floor(rng() * left.length), 1)[0];
    const ids = [...outfit, ...chosen, a].map((i) => i.id);
    if (!banned(ids) && !chosen.some((c) => c.shape && c.shape === a.shape)) chosen.push(a);
  }
  return chosen;
}

function notes(outfit: Item[], req: Request, all: Pool): string[] {
  const out: string[] = [];
  const w = warmthOf(outfit);
  const range = WARMTH_RANGE[req.weather];
  const warmLayers = outfit.filter((i) => isLayer(i) && points(i) > 0).map((i) => i.name);
  if (w < range.min) {
    out.push(
      req.weather === 'cold'
        ? 'Nothing in your closet stacks up warm enough for the cold, so this is the warmest outfit it makes. A jacket or warm hosiery would help.'
        : `This is the warmest outfit your closet makes, but it may be light for ${req.weather} weather.`,
    );
  } else if (w > range.max) {
    out.push(`Nothing in your closet is light enough for ${req.weather} weather, so this is the coolest outfit it makes.`);
  } else if (req.weather === 'cold') {
    out.push(
      warmLayers.length
        ? `Layered for the cold: ${list(warmLayers)} ${warmLayers.length === 1 ? 'adds' : 'add'} warmth.`
        : 'Warm pieces for the cold.',
    );
  } else if (req.weather === 'hot') {
    out.push('Light pieces for hot weather.');
  }
  if (req.weather === 'rain') {
    const safe = outfit.filter((i) => i.rainSafe && i.slot !== 'accessory');
    if (safe.length) out.push(`${safe.map((i) => i.name).join(' and ')} ${safe.length === 1 ? 'is' : 'are'} good in the rain.`);
    else if (![...all.outer, ...all.shoes].some((i) => i.rainSafe)) out.push('Rain warning: nothing in your closet is marked good in the rain.');
    else out.push('Rain warning: this outfit has nothing marked good in the rain.');
  }
  if (req.colorPref) {
    const n = outfit.filter((i) => i.colorName === req.colorPref);
    const color = req.colorPref.toLowerCase();
    const inCloset = Object.values(all).some((list) => list.some((i) => i.colorName === req.colorPref));
    out.push(
      n.length
        ? `Includes your ${color} pick: ${n.map((i) => i.name).join(', ')}.`
        : inCloset
          ? `No ${color} in this one. Swipe for the next.`
          : `Nothing ${color} in your closet yet.`,
    );
  }
  return out;
}

const list = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const pick = <T,>(list: T[], rng: Rng): T => list[Math.floor(rng() * list.length)];

/** Collage layout for any set of items: clothes in the middle; jacket, accessories, hosiery and shoes on the side. */
export function arrange(items: Item[]): { main: Item[]; side: Item[] } {
  const of = (...slots: string[]) => items.filter((i) => slots.includes(i.slot ?? ''));
  return {
    main: [...of('top'), ...of('onepiece'), ...of('bottom')],
    side: [...of('outer'), ...of('accessory'), ...of('hosiery'), ...of('shoes'), ...items.filter((i) => !i.slot)],
  };
}
