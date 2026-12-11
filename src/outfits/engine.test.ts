import { describe, expect, it } from 'vitest';
import type { Item, Weather } from '../db';
import { shapeById, type ShapeId } from '../templates';
import { seededRng, suggest, type History, type Result } from './engine';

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
  return r.suggestion;
}

describe('suggest', () => {
  it('always gives a complete outfit for every weather', () => {
    for (const weather of WEATHERS)
      for (let seed = 0; seed < 200; seed++) {
        const s = ok(suggest(closet, { occasion: 'casual', weather }, none, seededRng(seed)));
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

  it('adds a jacket when cold and never when hot', () => {
    for (let seed = 0; seed < 100; seed++) {
      const cold = ok(suggest(closet, { occasion: 'casual', weather: 'cold' }, none, seededRng(seed)));
      expect(cold.itemIds.some((id) => byId(id).slot === 'outer')).toBe(true);
      const hot = ok(suggest(closet, { occasion: 'casual', weather: 'hot' }, none, seededRng(seed)));
      expect(hot.itemIds.some((id) => byId(id).slot === 'outer')).toBe(false);
    }
  });

  it('skips heavy pieces in hot weather when lighter ones exist', () => {
    for (let seed = 0; seed < 100; seed++) {
      const s = ok(suggest(closet, { occasion: 'casual', weather: 'hot' }, none, seededRng(seed)));
      expect(s.itemIds.map(byId).filter((i) => i.slot !== 'accessory' && i.warmth === 'heavy')).toEqual([]);
    }
  });

  it('never suggests a never-pair combination', () => {
    const white = closet[0].id;
    const jeans = closet[3].id;
    const [a, b] = white < jeans ? [white, jeans] : [jeans, white];
    const history: History = { ...none, neverPair: [{ a, b }] };
    for (let seed = 0; seed < 200; seed++) {
      const s = ok(suggest(closet, { occasion: 'casual', weather: 'mild' }, history, seededRng(seed)));
      expect(s.itemIds.includes(white) && s.itemIds.includes(jeans)).toBe(false);
    }
  });

  it('ranks the preferred color higher without requiring it', () => {
    const count = (colorPref?: string) => {
      let hits = 0;
      for (let seed = 0; seed < 200; seed++) {
        const s = ok(suggest(closet, { occasion: 'casual', weather: 'mild', colorPref }, none, seededRng(seed)));
        if (s.itemIds.some((id) => byId(id).slot !== 'accessory' && byId(id).colorName === 'Pink')) hits++;
      }
      return hits;
    };
    expect(count('Pink')).toBeGreaterThan(count());
    // Still works when nothing matches.
    const s = ok(suggest(closet, { occasion: 'casual', weather: 'mild', colorPref: 'Purple' }, none, seededRng(1)));
    expect(s.notes.join(' ')).toMatch(/Nothing purple/);
  });

  it('a thumbs down makes that outfit rarer', () => {
    const rate = (history: History, ids: string[]) => {
      let hits = 0;
      for (let seed = 0; seed < 300; seed++) {
        const s = ok(suggest(closet, { occasion: 'casual', weather: 'mild' }, history, seededRng(seed)));
        if (ids.every((id) => s.itemIds.includes(id))) hits++;
      }
      return hits;
    };
    const first = ok(suggest(closet, { occasion: 'casual', weather: 'mild' }, none, seededRng(7)));
    const clothes = first.itemIds.filter((id) => byId(id).slot !== 'accessory');
    const disliked: History = { ...none, feedback: [{ itemIds: clothes, vote: -1 }] };
    expect(rate(disliked, clothes)).toBeLessThan(rate(none, clothes));
  });

  it('relaxes the occasion when nothing fits it, and says so', () => {
    const s = ok(suggest(closet, { occasion: 'formal', weather: 'mild' }, none, seededRng(3)));
    expect(s.relaxedOccasion).toBe(true);
    expect(s.notes[0]).toMatch(/mixes in other occasions/);
  });

  it('warns about rain without blocking', () => {
    const dry = closet.map((i) => ({ ...i, rainSafe: false }));
    const s = ok(suggest(dry, { occasion: 'casual', weather: 'rain' }, none, seededRng(2)));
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
    for (let seed = 0; seed < 50; seed++) {
      const s = ok(suggest([...closet, untagged], { occasion: 'casual', weather: 'mild' }, none, seededRng(seed)));
      expect(s.itemIds).not.toContain('photo-1');
    }
  });

  it('is repeatable with the same seed', () => {
    const a = ok(suggest(closet, { occasion: 'work', weather: 'cold' }, none, seededRng(42)));
    const b = ok(suggest(closet, { occasion: 'work', weather: 'cold' }, none, seededRng(42)));
    expect(a.itemIds).toEqual(b.itemIds);
  });
});
