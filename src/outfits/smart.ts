/**
 * Smart picks: the rules make a shortlist of valid outfits, Gemini reorders it, and the deck shows the first 3.
 * Whenever Gemini can't answer, the deck is the rules' own top 3, so the Outfits screen always works.
 */
import { pickOutfits, type PickResult } from '../ai';
import type { Item, NeverPair, PickedBy } from '../db';
import { COLOR_NAMES } from '../tags';
import { MAX_CANDIDATES, MAX_ITEMS, MAX_OUTFIT_ITEMS, MAX_TASTE, MIN_CANDIDATES, type AiItem, type Pick, type PickPayload } from './aiPicks';
import { coreKey, DECK_SIZE, seededRng, suggest, type History, type Request, type Suggestion } from './engine';

/** How many valid outfits the rules hand to Gemini. */
export const SHORTLIST_SIZE = 12;

/** A dealt card: an outfit, who put it in the deck, and Gemini's reason when it did. */
export interface Card extends Suggestion {
  pickedBy: PickedBy;
  /** The outfit's place in the rules' shortlist; 1 is the rules' own first choice. */
  ruleRank: number;
  why?: string;
}

export interface Vote {
  itemIds: string[];
  vote: 1 | -1;
  date?: number;
}

const ruleCard = (s: Suggestion, i: number): Card => ({ ...s, pickedBy: 'rules', ruleRank: i + 1 });

/** The rules' deck: the first 3 of the shortlist. */
export const rulesDeck = (shortlist: Suggestion[]) => shortlist.slice(0, DECK_SIZE).map(ruleCard);

/** What Gemini sees: short aliases for items (i1…) and outfits (c1…), the shortlist best-first, and recent votes. */
export function buildPayload(shortlist: Suggestion[], req: Request, votes: Vote[], items: Item[]): PickPayload {
  const byId = new Map(items.filter((i) => i.category).map((i) => [i.id, i]));
  const alias = new Map<string, string>();
  const name = (id: string) => {
    let a = alias.get(id);
    if (!a) alias.set(id, (a = `i${alias.size + 1}`));
    return a;
  };

  const candidates = shortlist.slice(0, MAX_CANDIDATES).map((s, n) => ({ id: `c${n + 1}`, items: s.itemIds.map(name) }));

  // Latest 10 likes and 10 dislikes, only items still in the closet, without going over the item limit.
  const taste = { liked: [] as string[][], disliked: [] as string[][] };
  const seen = new Set<string>();
  for (const v of [...votes].sort((a, b) => (b.date ?? Infinity) - (a.date ?? Infinity))) {
    const list = v.vote === 1 ? taste.liked : taste.disliked;
    const ids = [...new Set(v.itemIds)].filter((id) => byId.has(id)).slice(0, MAX_OUTFIT_ITEMS);
    const key = `${v.vote}:${[...ids].sort().join('|')}`;
    if (list.length >= MAX_TASTE || ids.length < 2 || seen.has(key)) continue;
    if (alias.size + ids.filter((id) => !alias.has(id)).length > MAX_ITEMS) continue;
    seen.add(key);
    list.push(ids.map(name));
  }

  const aiItems = [...alias].map(([id, a]): AiItem => {
    const i = byId.get(id)!;
    return {
      id: a,
      name: i.name,
      category: i.category!,
      color: i.colorName && COLOR_NAMES.includes(i.colorName) ? i.colorName : 'Custom',
      warmth: i.warmth ?? 'medium',
      occasions: [...i.occasions],
      rainSafe: i.rainSafe,
    };
  });

  const request: PickPayload['request'] = { occasion: req.occasion, weather: req.weather };
  if (req.colorPref) request.colorPref = req.colorPref;
  return { request, items: aiItems, candidates, taste };
}

/** Gemini's picks as cards, in its order. Unknown ids are skipped (the Worker already drops them). */
export function cardsFromPicks(picks: Pick[], shortlist: Suggestion[]): Card[] {
  const cards: Card[] = [];
  for (const p of picks) {
    const n = Number(/^c(\d+)$/.exec(p.id)?.[1]) - 1;
    const s = shortlist[n];
    if (!s || cards.some((c) => c.ruleRank === n + 1)) continue;
    cards.push({ ...s, pickedBy: 'ai', ruleRank: n + 1, why: p.why || undefined });
  }
  return cards;
}

/** Up to 3 cards: Gemini's first, then the rules' best that Gemini left out, if it picked fewer than 3. */
export function fillDeck(ai: Card[], shortlist: Suggestion[]): Card[] {
  const deck = ai.slice(0, DECK_SIZE);
  for (let i = 0; i < shortlist.length && deck.length < DECK_SIZE; i++)
    if (!deck.some((c) => c.ruleRank === i + 1)) deck.push(ruleCard(shortlist[i], i));
  return deck;
}

/**
 * After a 👎 or a new never-pair rule, keep Gemini's last order where it still holds: outfits still in the new
 * shortlist, without a never-pair combination, and not the card just thrown away. Ranks follow the new shortlist.
 */
export function reuseOrder(order: Card[], shortlist: Suggestion[], items: Item[], thrown: string[], neverPair: NeverPair[]): Card[] {
  const key = coreKey(items);
  const rank = new Map(shortlist.map((s, i) => [key(s.itemIds), i + 1]));
  const never = new Set(neverPair.map((p) => `${p.a}|${p.b}`));
  const banned = (ids: string[]) =>
    ids.some((x, i) => ids.slice(i + 1).some((y) => never.has(x < y ? `${x}|${y}` : `${y}|${x}`)));
  const gone = key(thrown);
  return order.flatMap((c) => {
    const k = key(c.itemIds);
    const r = rank.get(k);
    return r && k !== gone && !banned(c.itemIds) ? [{ ...c, ruleRank: r }] : [];
  });
}

// Session cache: the same choices with the same closet and votes make the same request, which is asked once.
const cache = new Map<string, Pick[]>();
export const clearPickCache = () => cache.clear();

/** Different random tie-breaks every app session, but the same shortlist for the same choices within one. */
const SESSION_SEED = (Math.random() * 2 ** 32) >>> 0;
export function seedFor(req: Request, session = SESSION_SEED): number {
  let h = 0x811c9dc5;
  for (const ch of `${req.occasion}|${req.weather}|${req.colorPref ?? ''}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  return (h ^ session) >>> 0;
}

export interface DealArgs {
  items: Item[];
  req: Request;
  votes: Vote[];
  neverPair: NeverPair[];
  recent: string[][];
  saved: string[][];
  /** The last Gemini order and the card just thrown away, on a 👎 or never-pair re-deal. */
  previous?: { order: Card[]; thrown: string[] } | null;
  /** False when AI is turned off in Settings: rules only, without reusing anything Gemini said before. */
  ai?: boolean;
  ask?: (p: PickPayload) => Promise<PickResult>;
  seed?: number;
}

export type Dealt =
  | { ok: false; message: string }
  | {
      ok: true;
      cards: Card[];
      /** Gemini's full order (up to 6), kept for re-deals. Null for a rules deck. */
      order: Card[] | null;
      /** Why the deck is rules only, when that's worth saying. */
      note: string;
    };

/**
 * Deal a deck. Returns at once when no Gemini call is needed (a re-deal from the last order, a cached answer,
 * rules only), or a promise when the deck waits on Gemini, so the screen knows when to show the loading card.
 */
export function dealDeck(a: DealArgs): Dealt | Promise<Dealt> {
  const history: History = { feedback: a.votes, neverPair: a.neverPair, recent: a.recent, saved: a.saved };
  const r = suggest(a.items, a.req, history, seededRng(a.seed ?? seedFor(a.req)), SHORTLIST_SIZE);
  if (!r.ok) return r;
  const shortlist = r.deck;
  const rules = (note = ''): Dealt => ({ ok: true, cards: rulesDeck(shortlist), order: null, note });
  const ai = (order: Card[]): Dealt => ({ ok: true, cards: fillDeck(order, shortlist), order, note: '' });

  if (a.ai === false) return rules();
  if (a.previous) {
    const kept = reuseOrder(a.previous.order, shortlist, a.items, a.previous.thrown, a.neverPair);
    if (kept.length >= Math.min(DECK_SIZE, shortlist.length)) return ai(kept);
  }
  // Too few outfits for Gemini to choose between.
  if (shortlist.length < MIN_CANDIDATES) return rules();

  const payload = buildPayload(shortlist, a.req, a.votes, a.items);
  const key = JSON.stringify(payload);
  const hit = cache.get(key);
  if (hit) return ai(cardsFromPicks(hit, shortlist));

  return (a.ask ?? pickOutfits)(payload).then((res) => {
    if (!res.ok) return rules(res.message);
    const order = cardsFromPicks(res.picks, shortlist);
    if (!order.length) return rules('Using rule picks: AI picks aren’t working right now.');
    cache.set(key, res.picks);
    return ai(order);
  });
}

type Counted = { itemIds: string[]; pickedBy?: PickedBy; ruleRank?: number };

/**
 * The experiment's scoreboard, from what's saved on the device: saves and votes on AI cards vs rule cards,
 * and how often a kept AI pick was one the rules had ranked 4th or lower. Null until there is anything to count.
 */
export function tally(feedback: (Counted & { vote: 1 | -1 })[], outfits: Counted[]): string | null {
  const count = (by: PickedBy) => {
    const saved = outfits.filter((o) => o.pickedBy === by).length;
    const up = feedback.filter((f) => f.pickedBy === by && f.vote === 1).length;
    const down = feedback.filter((f) => f.pickedBy === by && f.vote === -1).length;
    return { total: saved + up + down, text: `${saved} saved, ${up} 👍, ${down} 👎` };
  };
  const ai = count('ai');
  const rules = count('rules');
  if (!ai.total && !rules.total) return null;
  const deep = new Set(
    [...outfits, ...feedback.filter((f) => f.vote === 1)]
      .filter((x) => x.pickedBy === 'ai' && (x.ruleRank ?? 0) > DECK_SIZE)
      .map((x) => [...x.itemIds].sort().join('|')),
  ).size;
  return `AI picks: ${ai.text}. Rule picks: ${rules.text}. AI picks the rules ranked 4th or lower, kept: ${deep}.`;
}
