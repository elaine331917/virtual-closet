/**
 * Outfit suggestions from plain rules: score every outfit and deal the best few as a deck. No AI.
 * Pure functions: everything comes in as arguments, so tests can use a seeded random number generator.
 */
import type { Item, Occasion, Warmth, Weather } from '../db';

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
  relaxedOccasion: boolean;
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
const MAX_CANDIDATES = 600;
/** How many outfits a deck holds. */
export const DECK_SIZE = 3;

/** How well an item's warmth suits the weather, 0 (wrong) to 1 (right). */
const FIT: Record<Weather, Record<Warmth, number>> = {
  hot: { light: 1, medium: 0.4, heavy: 0 },
  mild: { light: 0.7, medium: 1, heavy: 0.3 },
  rain: { light: 0.6, medium: 1, heavy: 0.6 },
  cold: { light: 0.2, medium: 0.7, heavy: 1 },
};
const fit = (item: Item, weather: Weather) => FIT[weather][item.warmth ?? 'medium'];

type Pool = Record<'top' | 'bottom' | 'onepiece' | 'shoes' | 'outer' | 'accessory', Item[]>;

function pools(items: Item[]): Pool {
  const p: Pool = { top: [], bottom: [], onepiece: [], shoes: [], outer: [], accessory: [] };
  for (const i of items) if (i.slot && i.category) p[i.slot].push(i);
  return p;
}

/** Drop items that are wrong for the weather, unless that would leave nothing. */
function weatherFilter(list: Item[], weather: Weather): Item[] {
  const ok = list.filter((i) => fit(i, weather) > 0);
  return ok.length ? ok : list;
}

/**
 * The top outfits for a request, best first, as a deck of up to `size` cards.
 * Saved outfits are left out, and no two cards have the same clothes.
 * Randomness only breaks exact score ties, picks accessories and samples very large closets.
 */
export function suggest(items: Item[], req: Request, history: History, rng: Rng = Math.random, size = DECK_SIZE): Result {
  const all = pools(items);
  const missing = missingPieces(all);
  if (missing) return { ok: false, message: missing };

  // Prefer the chosen occasion; if no full outfit fits it, relax and say so.
  const byOccasion = pools(items.filter((i) => i.occasions.includes(req.occasion) || i.slot === 'accessory'));
  const relaxed = missingPieces(byOccasion) != null;
  const pool = relaxed ? all : byOccasion;

  const never = new Set(history.neverPair.map((p) => `${p.a}|${p.b}`));
  const banned = (ids: string[]) => {
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const [a, b] = ids[i] < ids[j] ? [ids[i], ids[j]] : [ids[j], ids[i]];
        if (never.has(`${a}|${b}`)) return true;
      }
    return false;
  };

  const tops = weatherFilter(pool.top, req.weather);
  const bottoms = weatherFilter(pool.bottom, req.weather);
  const onepieces = weatherFilter(pool.onepiece, req.weather);
  const shoes = weatherFilter(pool.shoes, req.weather);
  // Jackets: always for cold, offered for rain and mild, never for hot.
  const outers = req.weather === 'hot' ? [] : pool.outer.length ? pool.outer : all.outer;
  const outerChoices: (Item | null)[] =
    req.weather === 'cold' && outers.length ? outers : req.weather === 'hot' ? [null] : [null, ...outers];

  const bases: Item[][] = [...tops.flatMap((t) => bottoms.map((b) => [t, b])), ...onepieces.map((o) => [o])];
  const total = bases.length * shoes.length * outerChoices.length;

  const candidates: Item[][] = [];
  const add = (base: Item[], shoe: Item, outer: Item | null) => {
    const c = outer ? [...base, outer, shoe] : [...base, shoe];
    if (!banned(c.map((i) => i.id))) candidates.push(c);
  };
  if (total <= MAX_CANDIDATES) {
    for (const base of bases) for (const shoe of shoes) for (const outer of outerChoices) add(base, shoe, outer);
  } else {
    for (let n = 0; n < MAX_CANDIDATES; n++) add(pick(bases, rng), pick(shoes, rng), pick(outerChoices, rng));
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

  // Highest scores first; a random tiebreak keeps equal outfits from always coming in the same order.
  const ranked = unsaved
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

  const accessoryPool = pool.accessory.length ? pool.accessory : all.accessory;
  const deck = picked.map((chosen) => {
    const outfit = [...chosen, ...pickAccessories(accessoryPool, chosen, banned, rng)];
    const { main, side } = arrange(outfit);
    return {
      itemIds: [...main, ...side].map((i) => i.id),
      main,
      side,
      notes: notes(outfit, req, relaxed, all),
      relaxedOccasion: relaxed,
    };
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
  // Weather: average warmth fit of the clothes.
  s += 3 * (c.reduce((sum, i) => sum + fit(i, req.weather), 0) / c.length);
  if (req.weather === 'rain') s += 0.5 * c.filter((i) => i.rainSafe).length;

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

function notes(outfit: Item[], req: Request, relaxed: boolean, all: Pool): string[] {
  const out: string[] = [];
  const has = (slot: string) => outfit.some((i) => i.slot === slot);
  if (relaxed) out.push(`Not enough ${cap(req.occasion).toLowerCase()} pieces for a full outfit, so this mixes in other occasions.`);
  if (req.weather === 'cold') out.push(has('outer') ? 'Jacket added because it’s cold.' : 'It’s cold, but there’s no jacket in your closet yet.');
  if (req.weather === 'hot') out.push('Light pieces for hot weather.');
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

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const pick = <T,>(list: T[], rng: Rng): T => list[Math.floor(rng() * list.length)];

/** Collage layout for any set of items: clothes in the middle, jacket, accessories and shoes on the side. */
export function arrange(items: Item[]): { main: Item[]; side: Item[] } {
  const of = (...slots: string[]) => items.filter((i) => slots.includes(i.slot ?? ''));
  return {
    main: [...of('top'), ...of('onepiece'), ...of('bottom')],
    side: [...of('outer'), ...of('accessory'), ...of('shoes'), ...items.filter((i) => !i.slot)],
  };
}
