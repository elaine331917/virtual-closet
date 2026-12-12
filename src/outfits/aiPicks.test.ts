import { describe, expect, it } from 'vitest';
import { MAX_CANDIDATES, MAX_ITEMS, MAX_PICKS, MAX_WHY, validatePayload, validatePicks, whyFits, type AiItem, type PickPayload } from './aiPicks';

function samplePayload(): PickPayload {
  return {
    request: { occasion: 'casual', weather: 'mild' },
    items: [
      { id: 'i1', name: 'Tee', category: 'tops', color: 'White', warmth: 'light', occasions: ['casual'], rainSafe: false },
      { id: 'i2', name: 'Jeans', category: 'bottoms', color: 'Blue', warmth: 'medium', occasions: ['casual'], rainSafe: false },
      { id: 'i3', name: 'Sneakers', category: 'shoes', color: 'White', warmth: 'medium', occasions: ['casual'], rainSafe: false },
      { id: 'i4', name: 'Dress', category: 'dresses', color: 'Red', warmth: 'light', occasions: ['casual'], rainSafe: false },
      { id: 'i5', name: 'Sweater', category: 'tops', color: 'Custom', warmth: 'heavy', occasions: ['work'], rainSafe: false },
    ],
    candidates: [
      { id: 'c1', items: ['i1', 'i2', 'i3'] },
      { id: 'c2', items: ['i4', 'i3'] },
      { id: 'c3', items: ['i5', 'i2', 'i3'] },
    ],
    taste: { liked: [['i1', 'i2']], disliked: [] },
  };
}

const bad = (mutate: (p: any) => void) => {
  const p = samplePayload() as any;
  mutate(p);
  const r = validatePayload(p);
  expect(r.ok).toBe(false);
  return r.ok ? '' : r.error;
};

describe('validatePayload', () => {
  it('accepts a good request and returns a clean copy', () => {
    const r = validatePayload(samplePayload());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toEqual(samplePayload());
  });

  it('trims names to one short line', () => {
    const p = samplePayload();
    p.items[0].name = `  Long\nname | with ${'x'.repeat(80)}  `;
    const r = validatePayload(p);
    if (!r.ok) throw new Error(r.error);
    expect(r.value.items[0].name).not.toMatch(/[\n|]/);
    expect(r.value.items[0].name.length).toBeLessThanOrEqual(40);
  });

  it('rejects unknown tag values', () => {
    expect(bad((p) => (p.request.occasion = 'party'))).toMatch(/occasion/);
    expect(bad((p) => (p.request.weather = 'snow'))).toMatch(/weather/);
    expect(bad((p) => (p.request.colorPref = 'Teal'))).toMatch(/colorPref/);
    expect(bad((p) => (p.items[0].category = 'hats'))).toMatch(/category/);
    expect(bad((p) => (p.items[0].color = 'Teal'))).toMatch(/color/);
    expect(bad((p) => (p.items[0].warmth = 'toasty'))).toMatch(/warmth/);
    expect(bad((p) => (p.items[0].occasions = ['party']))).toMatch(/occasions/);
    expect(bad((p) => (p.items[0].rainSafe = 'yes'))).toMatch(/rainSafe/);
  });

  it('rejects outfits that name items not sent', () => {
    expect(bad((p) => (p.candidates[0].items = ['i1', 'i99']))).toMatch(/isn't in items/);
    expect(bad((p) => (p.taste.liked = [['i1', 'i42']]))).toMatch(/isn't in items/);
  });

  it('rejects repeated or malformed aliases', () => {
    expect(bad((p) => (p.items[1].id = 'i1'))).toMatch(/alias/);
    expect(bad((p) => (p.items[1].id = 'some-uuid'))).toMatch(/alias/);
    expect(bad((p) => (p.candidates[1].id = 'c1'))).toMatch(/alias/);
    expect(bad((p) => (p.candidates[0].items = ['i1', 'i1']))).toMatch(/different/);
  });

  it('rejects too few or too many outfits and items', () => {
    expect(bad((p) => p.candidates.pop())).toMatch(/candidates/);
    expect(bad((p) => (p.candidates = Array.from({ length: MAX_CANDIDATES + 1 }, (_, n) => ({ id: `c${n + 1}`, items: ['i1'] }))))).toMatch(
      /candidates/,
    );
    expect(
      bad((p) => {
        for (let n = 6; n <= MAX_ITEMS + 1; n++) p.items.push({ ...p.items[0], id: `i${n}` });
      }),
    ).toMatch(/items/);
    expect(bad((p) => (p.taste.liked = Array.from({ length: 11 }, () => ['i1', 'i2'])))).toMatch(/taste/);
  });

  it('rejects things that are not objects', () => {
    expect(validatePayload(null).ok).toBe(false);
    expect(validatePayload([]).ok).toBe(false);
    expect(validatePayload('hi').ok).toBe(false);
  });
});

describe('validatePicks', () => {
  const ids = ['c1', 'c2', 'c3'];

  it('keeps candidate ids in order and drops made-up and repeated ones', () => {
    const picks = validatePicks(
      { picks: [{ id: 'c3', why: 'a' }, { id: 'c9', why: 'b' }, { id: 'c3', why: 'c' }, { id: 'c1', why: 'd' }, { id: 7 }] },
      ids,
    );
    expect(picks).toEqual([
      { id: 'c3', why: 'a' },
      { id: 'c1', why: 'd' },
    ]);
  });

  it('cuts the why to one line of at most MAX_WHY characters', () => {
    const [p] = validatePicks({ picks: [{ id: 'c1', why: `Line one\n\nline   two ${'word '.repeat(60)}` }] }, ids);
    expect(p.why).toMatch(/^Line one line two word/);
    expect(p.why.length).toBeLessThanOrEqual(MAX_WHY);
    expect(p.why.endsWith('…')).toBe(true);
  });

  it(`keeps at most ${MAX_PICKS}`, () => {
    const many = Array.from({ length: 10 }, (_, n) => `c${n + 1}`);
    expect(validatePicks({ picks: many.map((id) => ({ id, why: '' })) }, many)).toHaveLength(MAX_PICKS);
  });

  it('returns nothing for a malformed reply', () => {
    expect(validatePicks(null, ids)).toEqual([]);
    expect(validatePicks({ picks: 'c1' }, ids)).toEqual([]);
    expect(validatePicks({ picks: [{ id: 'c8', why: 'x' }] }, ids)).toEqual([]);
  });
});

describe('whyFits', () => {
  const item = (id: string, name: string, category: AiItem['category'], color: string): AiItem => ({
    id, name, category, color, warmth: 'light', occasions: ['casual'], rainSafe: false,
  });
  const items = [
    item('i1', 'Long sleeve tee', 'tops', 'Blue'),
    item('i2', 'Midi skirt', 'bottoms', 'Custom'),
    item('i3', 'Sneakers', 'shoes', 'White'),
    item('i4', 'Cocktail dress', 'dresses', 'Black'),
    item('i5', 'Sneakers', 'shoes', 'Pink'),
    item('i6', 'Skirt', 'bottoms', 'Black'),
  ];
  const outfit = ['i1', 'i2', 'i3'];
  const fits = (why: string, ids = outfit) => whyFits(why, ids, items);

  it('rejects a sentence about another outfit', () => {
    expect(fits('The cocktail dress paired with pink sneakers keeps you cool and stylish.')).toBe(false);
    expect(fits('The cocktail dress paired with pink sneakers keeps you cool and stylish.', ['i4', 'i5'])).toBe(true);
  });

  it('rejects the right kind of piece in another item’s color', () => {
    expect(fits('A long sleeve tee with pink sneakers.')).toBe(false);
    expect(fits('A long sleeve tee with white sneakers.')).toBe(true);
  });

  it('allows a shorter name, a different case and a singular or plural', () => {
    expect(fits('The skirt and a LONG SLEEVE TEE are easy together.')).toBe(true);
    expect(fits('Each white sneaker pops.')).toBe(true);
    expect(fits('Cocktail dresses are fun.')).toBe(false);
  });

  it('allows a sentence that names no item, or none at all', () => {
    expect(fits('An easy, breezy look.')).toBe(true);
    expect(fits('')).toBe(true);
  });
});
