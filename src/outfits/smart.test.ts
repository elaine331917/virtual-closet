import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from '../db';
import { shapeById, type ShapeId } from '../templates';
import { validatePayload, type PickPayload } from './aiPicks';
import { coreKey, DECK_SIZE, seededRng, suggest } from './engine';
import {
  buildPayload,
  cardsFromPicks,
  clearPickCache,
  dealDeck,
  fillDeck,
  reuseOrder,
  seedFor,
  SHORTLIST_SIZE,
  tally,
  type Card,
  type DealArgs,
} from './smart';
import type { PickResult } from '../ai';

let n = 0;
function item(shape: ShapeId, colorName: string, extra: Partial<Item> = {}): Item {
  const s = shapeById[shape];
  return {
    id: `${shape}-${colorName}-${n++}`.toLowerCase(),
    createdAt: 0,
    updatedAt: 0,
    source: 'template',
    shape,
    category: s.category,
    slot: s.slot,
    color: '#000000',
    colorName,
    warmth: s.warmth,
    occasions: [...s.occasions],
    rainSafe: s.rainSafe,
    name: s.name,
    editedFields: [],
    ...extra,
  };
}

const closet: Item[] = [
  item('tee', 'White'),
  item('tee', 'Pink'),
  item('tee', 'Green', { name: 'Polo' }),
  item('sweater', 'Grey', { warmth: 'medium' }),
  item('jeans', 'Blue'),
  item('jeans', 'Black', { name: 'Trousers' }),
  item('skirt', 'Black', { occasions: ['casual', 'work'] }),
  item('dress', 'Red'),
  item('sneakers', 'White'),
  item('sneakers', 'Black', { name: 'Boots', warmth: 'medium', rainSafe: true }),
  item('jacket', 'Brown'),
  item('bag', 'Beige'),
  item('glasses', 'Black'),
];
const req = { occasion: 'casual', weather: 'mild' } as const;
const key = coreKey(closet);
const base = (extra: Partial<DealArgs> = {}): DealArgs => ({
  items: closet,
  req,
  votes: [],
  neverPair: [],
  recent: [],
  saved: [],
  seed: 5,
  ...extra,
});
const shortlistOf = (args: DealArgs) => {
  const r = suggest(args.items, args.req, { feedback: args.votes, neverPair: args.neverPair, recent: args.recent, saved: args.saved }, seededRng(args.seed!), SHORTLIST_SIZE);
  if (!r.ok) throw new Error(r.message);
  return r.deck;
};
/** A fake Gemini that picks the given candidate numbers (1-based). */
const askPicking = (...nums: number[]) =>
  vi.fn(async (p: PickPayload): Promise<PickResult> => ({ ok: true, picks: nums.map((k) => ({ id: `c${k}`, why: `Pick ${k}` })) }));

beforeEach(() => clearPickCache());

describe('the shortlist', () => {
  it('has 12 valid outfits: none saved, no never-pair, no repeated clothes', () => {
    const white = closet[0].id;
    const jeans = closet[4].id;
    const [a, b] = white < jeans ? [white, jeans] : [jeans, white];
    const saved = [shortlistOf(base())[0].itemIds];
    const list = shortlistOf(base({ neverPair: [{ a, b }], saved }));
    expect(list).toHaveLength(SHORTLIST_SIZE);
    const keys = list.map((s) => key(s.itemIds));
    expect(new Set(keys).size).toBe(SHORTLIST_SIZE);
    expect(keys).not.toContain(key(saved[0]));
    for (const s of list) expect(s.itemIds.includes(white) && s.itemIds.includes(jeans)).toBe(false);
  });
});

describe('buildPayload', () => {
  it('uses short aliases that map back to the real items, and passes its own validation', () => {
    const shortlist = shortlistOf(base());
    const liked = shortlist[5].itemIds;
    const p = buildPayload(shortlist, req, [{ itemIds: liked, vote: 1, date: 1 }], closet);
    expect(validatePayload(p).ok).toBe(true);
    expect(p.candidates).toHaveLength(SHORTLIST_SIZE);
    expect(JSON.stringify(p)).not.toMatch(/tee-|jeans-|sneakers-/); // no real ids leave the device
    // Every alias stands for one real item, the same one each time it appears.
    const names = new Map(p.items.map((i) => [i.id, i.name]));
    shortlist.forEach((s, k) => {
      expect(p.candidates[k].items.map((a) => names.get(a))).toEqual(s.itemIds.map((id) => closet.find((i) => i.id === id)!.name));
    });
    expect(p.taste.liked).toHaveLength(1);
  });

  it('sends the latest 10 likes and dislikes, only for items still in the closet', () => {
    const shortlist = shortlistOf(base());
    const votes = Array.from({ length: 14 }, (_, d) => ({ itemIds: shortlist[d % 6].itemIds, vote: (d % 2 ? 1 : -1) as 1 | -1, date: d }));
    votes.push({ itemIds: [closet[0].id, 'deleted-item'], vote: 1, date: 100 }); // only one item left: dropped
    const p = buildPayload(shortlist, req, votes, closet);
    expect(p.taste.liked.length).toBeLessThanOrEqual(10);
    expect(p.taste.disliked.length).toBeLessThanOrEqual(10);
    for (const g of [...p.taste.liked, ...p.taste.disliked]) expect(g.length).toBeGreaterThanOrEqual(2);
  });

  it('sends Custom for colors that are not presets', () => {
    const odd = closet.map((i, k) => (k === 0 ? { ...i, colorName: 'Custom' } : k === 4 ? { ...i, colorName: undefined } : i));
    const p = buildPayload(shortlistOf(base({ items: odd })), req, [], odd);
    expect(validatePayload(p).ok).toBe(true);
  });
});

describe('cards from picks', () => {
  const shortlist = shortlistOf(base());

  it('maps picks back in Gemini order, with the rules rank and why', () => {
    const cards = cardsFromPicks([{ id: 'c7', why: 'Nice' }, { id: 'c2', why: '' }, { id: 'c99', why: 'x' }], shortlist);
    expect(cards.map((c) => [c.ruleRank, c.pickedBy, c.why])).toEqual([
      [7, 'ai', 'Nice'],
      [2, 'ai', undefined],
    ]);
    expect(cards[0].itemIds).toEqual(shortlist[6].itemIds);
  });

  it('fills a short AI deck with the rules’ best', () => {
    const deck = fillDeck(cardsFromPicks([{ id: 'c2', why: 'x' }], shortlist), shortlist);
    expect(deck.map((c) => [c.ruleRank, c.pickedBy])).toEqual([
      [2, 'ai'],
      [1, 'rules'],
      [3, 'rules'],
    ]);
  });
});

describe('dealDeck', () => {
  it('asks Gemini once and deals its first 3 picks', async () => {
    const ask = askPicking(5, 9, 1, 2);
    const out = dealDeck(base({ ask }));
    expect(out).toBeInstanceOf(Promise);
    const d = await out;
    if (!d.ok) throw new Error(d.message);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(d.cards.map((c) => c.ruleRank)).toEqual([5, 9, 1]);
    expect(d.cards.every((c) => c.pickedBy === 'ai' && c.why)).toBe(true);
    expect(d.order).toHaveLength(4);
  });

  it('uses the session cache for the same choices', async () => {
    const ask = askPicking(5, 9, 1);
    await dealDeck(base({ ask }));
    const again = dealDeck(base({ ask }));
    expect(again).not.toBeInstanceOf(Promise);
    expect(ask).toHaveBeenCalledTimes(1);
    if (!('then' in again) && again.ok) expect(again.cards.map((c) => c.ruleRank)).toEqual([5, 9, 1]);
  });

  it('falls back to the rules deck with a note when AI fails', async () => {
    const ask = vi.fn(async (): Promise<PickResult> => ({ ok: false, reason: 'busy', message: 'Using rule picks: busy.' }));
    const d = await dealDeck(base({ ask }));
    if (!d.ok) throw new Error(d.message);
    expect(d.cards.map((c) => [c.ruleRank, c.pickedBy])).toEqual([
      [1, 'rules'],
      [2, 'rules'],
      [3, 'rules'],
    ]);
    expect(d.note).toMatch(/busy/);
    expect(d.order).toBeNull();
  });

  it('does not ask when the closet makes fewer than 3 outfits', () => {
    const tiny = [item('tee', 'White'), item('tee', 'Pink'), item('jeans', 'Blue'), item('sneakers', 'White')];
    const ask = askPicking(1);
    const d = dealDeck(base({ items: tiny, req: { occasion: 'casual', weather: 'hot' }, ask }));
    expect(d).not.toBeInstanceOf(Promise);
    expect(ask).not.toHaveBeenCalled();
  });

  it('uses the rules alone when AI is off, even with an answer cached or an order to reuse', async () => {
    const first = await dealDeck(base({ ask: askPicking(5, 9, 1, 2, 7) }));
    if (!first.ok) throw new Error(first.message);
    const ask = askPicking(5);
    for (const previous of [null, { order: first.order!, thrown: first.cards[0].itemIds }]) {
      const d = dealDeck(base({ ai: false, ask, previous }));
      if ('then' in d || !d.ok) throw new Error('expected a deck at once');
      expect(d.cards.map((c) => c.pickedBy)).toEqual(['rules', 'rules', 'rules']);
      expect(d.note).toBe('');
    }
    expect(ask).not.toHaveBeenCalled();
  });

  it('re-deals after a 👎 from the cached order without a call', async () => {
    const first = await dealDeck(base({ ask: askPicking(5, 9, 1, 2, 7) }));
    if (!first.ok) throw new Error(first.message);
    const thrown = first.cards[1]; // 👎 on the second card
    const ask = askPicking(1);
    const again = dealDeck(
      base({ ask, votes: [{ itemIds: thrown.itemIds, vote: -1, date: Date.now() }], previous: { order: first.order!, thrown: thrown.itemIds } }),
    );
    expect(again).not.toBeInstanceOf(Promise);
    expect(ask).not.toHaveBeenCalled();
    if ('then' in again || !again.ok) throw new Error('expected a deck');
    const keys = again.cards.map((c) => key(c.itemIds));
    expect(keys).not.toContain(key(thrown.itemIds));
    expect(keys).toEqual([first.order![0], first.order![2], first.order![3]].map((c) => key(c.itemIds)));
    expect(again.cards.every((c) => c.pickedBy === 'ai')).toBe(true);
  });

  it('asks again when fewer than 3 cached picks remain', async () => {
    const first = await dealDeck(base({ ask: askPicking(5, 9, 1) }));
    if (!first.ok) throw new Error(first.message);
    const thrown = first.cards[0];
    const ask = askPicking(2, 3, 4);
    const again = dealDeck(base({ ask, votes: [{ itemIds: thrown.itemIds, vote: -1, date: Date.now() }], previous: { order: first.order!, thrown: thrown.itemIds } }));
    expect(again).toBeInstanceOf(Promise);
    await again;
    expect(ask).toHaveBeenCalledTimes(1);
    // The new dislike goes to Gemini.
    expect(ask.mock.calls[0][0].taste.disliked).toHaveLength(1);
  });

  it('drops cached picks that a new never-pair rule forbids', async () => {
    const first = await dealDeck(base({ ask: askPicking(1, 2, 3, 4, 5, 6) }));
    if (!first.ok) throw new Error(first.message);
    const order = first.order!;
    // Forbid a pair inside the 3rd pick, while throwing away the 1st.
    const [x, y] = order[2].itemIds;
    const pair = x < y ? { a: x, b: y } : { a: y, b: x };
    const kept = reuseOrder(order, shortlistOf(base({ neverPair: [pair] })), closet, order[0].itemIds, [pair]);
    const keys = kept.map((c) => key(c.itemIds));
    expect(keys).not.toContain(key(order[0].itemIds));
    expect(keys).not.toContain(key(order[2].itemIds));
  });
});

describe('seedFor', () => {
  it('is the same for the same choices and differs between them', () => {
    expect(seedFor(req, 1)).toBe(seedFor({ ...req }, 1));
    expect(seedFor(req, 1)).not.toBe(seedFor({ ...req, weather: 'cold' }, 1));
    expect(seedFor(req, 1)).not.toBe(seedFor(req, 2));
  });
});

describe('tally', () => {
  it('counts AI and rule cards apart, and kept AI picks the rules ranked 4th or lower', () => {
    const o = (pickedBy: Card['pickedBy'], ruleRank: number, ids: string[]) => ({ itemIds: ids, pickedBy, ruleRank });
    const line = tally(
      [
        { ...o('ai', 5, ['a', 'b']), vote: 1 },
        { ...o('ai', 2, ['c', 'd']), vote: -1 },
        { ...o('rules', 1, ['e', 'f']), vote: 1 },
        { itemIds: ['old'], vote: 1 }, // from before the experiment: not counted
      ],
      [o('ai', 5, ['b', 'a']), o('ai', 4, ['g', 'h']), o('rules', 2, ['i', 'j'])],
    );
    expect(line).toBe('AI picks: 2 saved, 1 👍, 1 👎. Rule picks: 1 saved, 1 👍, 0 👎. AI picks the rules ranked 4th or lower, kept: 2.');
  });

  it('is null with nothing to count', () => {
    expect(tally([{ itemIds: ['x'], vote: 1 }], [])).toBeNull();
  });
});
