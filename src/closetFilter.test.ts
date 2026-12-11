import { describe, expect, it } from 'vitest';
import { photoItem, type Item } from './db';
import {
  applyFilters,
  emptyFilters,
  filterOptions,
  loadFilters,
  matchesFilters,
  saveFilters,
  selectedCount,
  toggle,
  type ClosetFilters,
} from './closetFilter';
import { shapeById, type ShapeId } from './templates';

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

const blueTee = item('tee', 'Blue'); // light, casual + sport
const redSweater = item('sweater', 'Red'); // heavy, casual + work
const blackJeans = item('jeans', 'Black'); // medium, casual
const blueJacket = item('jacket', 'Blue'); // heavy, casual + work, rain-safe
const customSkirt = item('skirt', 'Custom', { color: '#2a9d8f' }); // light, casual + work
const untagged = photoItem(1);
const closet = [blueTee, redSweater, blackJeans, blueJacket, customSkirt, untagged];

const f = (patch: Partial<ClosetFilters>): ClosetFilters => ({ ...emptyFilters(), ...patch });
const ids = (items: Item[]) => items.map((i) => i.id);

describe('matchesFilters', () => {
  it('shows everything with no filters', () => {
    expect(applyFilters(closet, emptyFilters())).toEqual(closet);
  });

  it('treats tags of the same kind as OR', () => {
    expect(ids(applyFilters(closet, f({ color: ['Blue', 'Red'] })))).toEqual(ids([blueTee, redSweater, blueJacket]));
    expect(ids(applyFilters(closet, f({ category: ['tops', 'bottoms'] })))).toEqual(
      ids([blueTee, redSweater, blackJeans, customSkirt]),
    );
  });

  it('treats different kinds as AND', () => {
    expect(ids(applyFilters(closet, f({ color: ['Blue', 'Red'], occasion: ['work'] })))).toEqual(
      ids([redSweater, blueJacket]),
    );
    expect(ids(applyFilters(closet, f({ color: ['Blue'], warmth: ['heavy'], rain: ['rain-safe'] })))).toEqual(
      ids([blueJacket]),
    );
  });

  it('matches an occasion when any of the item occasions is selected', () => {
    expect(ids(applyFilters(closet, f({ occasion: ['sport', 'formal'] })))).toEqual(ids([blueTee]));
  });

  it('never matches untagged items on color, warmth or occasion', () => {
    for (const filters of [f({ color: ['Grey'] }), f({ warmth: ['medium'] }), f({ occasion: ['casual'] })]) {
      expect(matchesFilters(untagged, filters)).toBe(false);
    }
  });

  it('finds untagged items through the Untagged category', () => {
    expect(ids(applyFilters(closet, f({ category: ['untagged', 'shoes'] })))).toEqual(ids([untagged]));
  });

  it('matches custom colors as one Custom tag', () => {
    expect(ids(applyFilters(closet, f({ color: ['Custom'] })))).toEqual(ids([customSkirt]));
  });
});

describe('filterOptions', () => {
  const groups = filterOptions(closet, emptyFilters());
  const group = (kind: string) => groups.find((g) => g.kind === kind)!;

  it('lists the kinds in order', () => {
    expect(groups.map((g) => g.kind)).toEqual(['category', 'color', 'warmth', 'occasion', 'rain']);
  });

  it('lists only tags in use, with counts, in display order', () => {
    expect(group('color').options.map((o) => [o.value, o.count])).toEqual([
      ['Black', 1],
      ['Red', 1],
      ['Blue', 2],
      ['Custom', 1],
    ]);
    expect(group('category').options.map((o) => [o.label, o.count])).toEqual([
      ['Tops', 2],
      ['Bottoms', 2],
      ['Jackets', 1],
      ['Untagged', 1],
    ]);
    expect(group('occasion').options.map((o) => o.value)).toEqual(['casual', 'work', 'sport']);
    expect(group('rain').options).toEqual([{ value: 'rain-safe', label: 'Good in the rain', count: 1 }]);
  });

  it('gives color options a swatch', () => {
    expect(group('color').options.find((o) => o.value === 'Custom')?.swatch).toBe('custom');
    expect(group('color').options.find((o) => o.value === 'Blue')?.swatch).toMatch(/^#/);
  });

  it('keeps a selected option with no items so it can be cleared', () => {
    const color = filterOptions(closet, f({ color: ['Green'] })).find((g) => g.kind === 'color')!;
    expect(color.options.find((o) => o.value === 'Green')).toMatchObject({ count: 0 });
  });
});

describe('toggle and selectedCount', () => {
  it('adds and removes a tag', () => {
    const on = toggle(emptyFilters(), 'color', 'Blue');
    expect(on.color).toEqual(['Blue']);
    expect(selectedCount(toggle(on, 'warmth', 'light'))).toBe(2);
    expect(toggle(on, 'color', 'Blue').color).toEqual([]);
  });
});

describe('loadFilters and saveFilters', () => {
  const store = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };

  it('round-trips filters', () => {
    const s = store();
    const filters = f({ color: ['Blue'], occasion: ['work'] });
    saveFilters(filters, s);
    expect(loadFilters(s)).toEqual(filters);
  });

  it('ignores bad data', () => {
    const s = store();
    s.setItem('closet-filters', '{not json');
    expect(loadFilters(s)).toEqual(emptyFilters());
    s.setItem('closet-filters', JSON.stringify({ color: 'Blue', category: ['tops', 'hats', 3] }));
    expect(loadFilters(s)).toEqual(f({ category: ['tops'] }));
  });

  it('works without storage', () => {
    expect(loadFilters(undefined)).toEqual(emptyFilters());
  });
});
