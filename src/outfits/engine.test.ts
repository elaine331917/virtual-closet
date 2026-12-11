import { describe, expect, it } from 'vitest';
import type { Item, Weather } from '../db';
import { shapeById, type ShapeId } from '../templates';
import { coreKey, DECK_SIZE, NO_OCCASION_OUTFITS, seededRng, suggest, warmthOf, type History, type Result } from './engine';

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
  item('sweater', 'Grey'),
  item('jeans', 'Blue'),
  item('skirt', 'Black', { occasions: ['casual', 'work'] }),
  item('dress', 'Red'),
  item('sneakers', 'White'),
  item('sneakers', 'Black', { name: 'Boots', warmth: 'heavy', rainSafe: true }),
  item('jacket', 'Brown'),
  item('bag', 'Beige'),
  item('glasses', 'Black'),
  item('jewelry', 'Yellow'),
];
const none: History = { feedback: [], neverPair: [], recent: [] };
const byId = (id: string) => closet.find((i) => i.id === id)!;
const WEATHERS: Weather[] = ['hot', 'mild', 'cold', 'rain'];

function ok(r: Result) {
  if (!r.ok) throw new Error(r.message);
  return r.deck;
}
const clothesOf = (ids: string[]) => ids.filter((id) => byId(id).slot !== 'accessory');

describe('suggest', () => {
  it('always gives complete outfits for every weather', () => {
    for (const weather of WEATHERS)
      for (let seed = 0; seed < 50; seed++)
        for (const s of ok(suggest(closet, { occasion: 'casual', weather }, none, seededRng(seed)))) {
          const slots = s.itemIds.map((id) => byId(id).slot);
          const base = slots.includes('onepiece') || (slots.includes('top') && slots.includes('bottom'));
          expect(base, `${weather} seed ${seed}`).toBe(true);
          expect(slots.filter((x) => x === 'shoes')).toHaveLength(1);
          expect(slots.filter((x) => x === 'top').length).toBeLessThanOrEqual(1);
          expect(slots.filter((x) => x === 'bottom').length).toBeLessThanOrEqual(1);
          expect(slots.filter((x) => x === 'accessory').length).toBeLessThanOrEqual(2);
          expect(!(slots.includes('onepiece') && slots.includes('top'))).toBe(true);
        }
  });

  it('deals a deck of 3 different outfits', () => {
    for (const weather of WEATHERS) {
      const deck = ok(suggest(closet, { occasion: 'casual', weather }, none, seededRng(1)));
      expect(deck).toHaveLength(DECK_SIZE);
      const keys = deck.map((s) => coreKey(closet)(s.itemIds));
      expect(new Set(keys).size).toBe(DECK_SIZE);
    }
  });

  it('deals fewer cards when the closet makes fewer outfits', () => {
    const tiny = [item('tee', 'White'), item('tee', 'Pink'), item('jeans', 'Blue'), item('sneakers', 'White')];
    expect(ok(suggest(tiny, { occasion: 'casual', weather: 'hot' }, none))).toHaveLength(2);
  });

  it('puts the jacket on the best cold outfit and never adds one when hot', () => {
    for (let seed = 0; seed < 30; seed++) {
      const [best] = ok(suggest(closet, { occasion: 'casual', weather: 'cold' }, none, seededRng(seed)));
      expect(best.itemIds.some((id) => byId(id).slot === 'outer')).toBe(true);
      for (const s of ok(suggest(closet, { occasion: 'casual', weather: 'hot' }, none, seededRng(seed))))
        expect(s.itemIds.some((id) => byId(id).slot === 'outer')).toBe(false);
    }
  });

  it('skips heavy pieces in hot weather when lighter ones exist', () => {
    for (const s of ok(suggest(closet, { occasion: 'casual', weather: 'hot' }, none, seededRng(1))))
      expect(s.itemIds.map(byId).filter((i) => i.slot !== 'accessory' && i.warmth === 'heavy')).toEqual([]);
  });

  describe('stacked warmth', () => {
    const shirt = item('tee', 'White', { name: 'Shirt' });
    const mini = item('skirt', 'Black', { name: 'Mini skirt' });
    const flats = item('sneakers', 'Black', { name: 'Flats', warmth: 'light' });
    const coat = item('jacket', 'Brown', { name: 'Jacket' });
    const tights = item('sneakers', 'Black', {
      name: 'Fleece tights',
      shape: undefined,
      source: 'photo',
      category: 'hosiery',
      slot: 'hosiery',
      warmth: 'heavy',
    });
    const layered = [shirt, mini, flats, coat, tights];
    const ids = (s: { itemIds: string[] }) => [...s.itemIds].sort();

    it('adds up every piece but accessories', () => {
      expect(warmthOf([shirt, mini, flats])).toBe(0);
      expect(warmthOf([shirt, mini, flats, coat, tights])).toBe(4);
      expect(warmthOf([...closet.filter((i) => i.slot === 'accessory'), shirt])).toBe(0);
    });

    it('a shirt and mini skirt are for hot weather', () => {
      const deck = ok(suggest(layered, { occasion: 'casual', weather: 'hot' }, none, seededRng(1)));
      expect(ids(deck[0])).toEqual([shirt.id, mini.id, flats.id].sort());
      expect(deck[0].notes.join(' ')).toMatch(/Light pieces/);
    });

    it('with a jacket and fleece tights they work for the cold', () => {
      const boots = item('sneakers', 'Brown', { name: 'Boots', warmth: 'medium' });
      const deck = ok(suggest([...layered, boots], { occasion: 'casual', weather: 'cold' }, none, seededRng(1)));
      expect(deck).toHaveLength(1);
      expect(ids(deck[0])).toEqual([shirt.id, mini.id, boots.id, coat.id, tights.id].sort());
      expect(deck[0].notes.join(' ')).toMatch(/Layered for the cold: Fleece tights and Jacket add warmth/);
    });

    it('leaves layers off when they would make it too warm', () => {
      for (const s of ok(suggest(layered, { occasion: 'casual', weather: 'hot' }, none, seededRng(2))))
        expect(s.itemIds).not.toContain(tights.id);
    });

    it('when nothing is warm enough, deals the warmest outfit and says so', () => {
      const [s] = ok(suggest([shirt, mini, flats], { occasion: 'casual', weather: 'cold' }, none, seededRng(1)));
      expect(s.notes.join(' ')).toMatch(/warm enough for the cold/);
    });

    it('never uses hosiery as the bottoms', () => {
      const r = suggest([shirt, tights, flats], { occasion: 'casual', weather: 'cold' }, none);
      expect(r.ok).toBe(false);
    });
  });

  it('never suggests a never-pair combination', () => {
    const white = closet[0].id;
    const jeans = closet[3].id;
    const [a, b] = white < jeans ? [white, jeans] : [jeans, white];
    const history: History = { ...none, neverPair: [{ a, b }] };
    for (let seed = 0; seed < 50; seed++)
      for (const s of ok(suggest(closet, { occasion: 'casual', weather: 'mild' }, history, seededRng(seed))))
        expect(s.itemIds.includes(white) && s.itemIds.includes(jeans)).toBe(false);
  });

  it('puts the preferred color first without requiring it', () => {
    const pinkClothes = (ids: string[]) => clothesOf(ids).some((id) => byId(id).colorName === 'Pink');
    const deck = ok(suggest(closet, { occasion: 'casual', weather: 'mild', colorPref: 'Pink' }, none, seededRng(1)));
    expect(pinkClothes(deck[0].itemIds)).toBe(true);
    // Still works when nothing matches.
    const purple = ok(suggest(closet, { occasion: 'casual', weather: 'mild', colorPref: 'Purple' }, none, seededRng(1)));
    expect(purple[0].notes.join(' ')).toMatch(/Nothing purple/);
  });

  it('a thumbs down moves that outfit down the deck', () => {
    const req = { occasion: 'casual', weather: 'mild' } as const;
    const key = coreKey(closet);
    const best = clothesOf(ok(suggest(closet, req, none, seededRng(7)))[0].itemIds);
    const disliked: History = { ...none, feedback: [{ itemIds: best, vote: -1 }] };
    const after = ok(suggest(closet, req, disliked, seededRng(7))).map((s) => key(s.itemIds));
    expect(after[0]).not.toBe(key(best));
  });

  it('suggests nothing when no outfit fits the occasion', () => {
    const r = suggest(closet, { occasion: 'formal', weather: 'mild' }, none, seededRng(3));
    expect(r).toEqual({ ok: false, message: NO_OCCASION_OUTFITS });
  });

  it('never mixes in pieces from other occasions', () => {
    const withWorkShoes = [...closet, item('sneakers', 'Black', { name: 'Loafers', occasions: ['work'] })];
    const find = (id: string) => withWorkShoes.find((i) => i.id === id)!;
    for (const weather of WEATHERS)
      for (const s of ok(suggest(withWorkShoes, { occasion: 'work', weather }, none, seededRng(4))))
        for (const id of s.itemIds) if (find(id).slot !== 'accessory') expect(find(id).occasions).toContain('work');
  });

  it('warns about rain without blocking', () => {
    const dry = closet.map((i) => ({ ...i, rainSafe: false }));
    const [s] = ok(suggest(dry, { occasion: 'casual', weather: 'rain' }, none, seededRng(2)));
    expect(s.notes.join(' ')).toMatch(/Rain warning/);
  });

  it('says what is missing', () => {
    const noShoes = closet.filter((i) => i.slot !== 'shoes');
    const r = suggest(noShoes, { occasion: 'casual', weather: 'mild' }, none, seededRng(1));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/shoes/);
    const r2 = suggest([], { occasion: 'casual', weather: 'mild' }, none);
    expect(r2.ok).toBe(false);
  });

  it('ignores untagged photo items', () => {
    const untagged: Item = { ...closet[0], id: 'photo-1', category: undefined, slot: undefined, shape: undefined, source: 'photo' };
    for (const s of ok(suggest([...closet, untagged], { occasion: 'casual', weather: 'mild' }, none, seededRng(1))))
      expect(s.itemIds).not.toContain('photo-1');
  });

  it('is repeatable with the same seed', () => {
    const a = ok(suggest(closet, { occasion: 'casual', weather: 'cold' }, none, seededRng(42)));
    const b = ok(suggest(closet, { occasion: 'casual', weather: 'cold' }, none, seededRng(42)));
    expect(a.map((s) => s.itemIds)).toEqual(b.map((s) => s.itemIds));
  });

  describe('saved outfits', () => {
    const key = coreKey(closet);
    const req = { occasion: 'casual', weather: 'mild' } as const;

    it('never deals a saved outfit, even with a different accessory', () => {
      const best = clothesOf(ok(suggest(closet, req, none, seededRng(9)))[0].itemIds);
      const bag = closet.find((i) => i.shape === 'bag')!.id;
      for (let seed = 0; seed < 30; seed++) {
        const deck = ok(suggest(closet, req, { ...none, saved: [[...best, bag]] }, seededRng(seed)));
        expect(deck.map((s) => key(s.itemIds))).not.toContain(key(best));
        expect(deck).toHaveLength(DECK_SIZE);
      }
    });

    it('says so when every outfit is saved', () => {
      const tiny = [item('tee', 'White'), item('jeans', 'Blue'), item('sneakers', 'White')];
      const r = suggest(tiny, { occasion: 'casual', weather: 'hot' }, { ...none, saved: [tiny.map((i) => i.id)] });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/saved every outfit/);
    });
  });
});
