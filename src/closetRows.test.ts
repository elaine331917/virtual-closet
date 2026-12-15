import { describe, expect, it } from 'vitest';
import { photoItem, type Category, type Item } from './db';
import { clampIndex, frontIndex, groupRows, poseFor, swipeSteps } from './closetRows';

let n = 0;
function item(category: Category | undefined, name = category ?? 'x'): Item {
  return {
    id: `${name}-${n++}`,
    createdAt: 0,
    updatedAt: 0,
    source: 'template',
    category,
    occasions: [],
    rainSafe: false,
    name,
    editedFields: [],
  };
}

describe('groupRows', () => {
  const jacket = item('jackets');
  const shirt = item('tops');
  const tights = item('hosiery');
  const boots = item('shoes');
  const pants = item('bottoms');
  const closet = [jacket, shirt, tights, boots, pants];

  it('puts each category in its row, first category first', () => {
    const rows = groupRows(closet, closet, false);
    expect(rows.map((r) => r.id)).toEqual(['tops', 'bottoms', 'dresses', 'feet', 'accessories']);
    expect(rows[0].items).toEqual([shirt, jacket]);
    expect(rows[3].items).toEqual([boots, tights]);
  });

  it('keeps rows the closet has nothing for, so they can say so', () => {
    const rows = groupRows(closet, closet, false);
    expect(rows.find((r) => r.id === 'dresses')?.items).toEqual([]);
  });

  it('shows "Not sorted yet" only for untagged photos', () => {
    expect(groupRows(closet, closet, false).some((r) => r.id === 'unsorted')).toBe(false);
    const photo = photoItem(1);
    const rows = groupRows([...closet, photo], [...closet, photo], false);
    expect(rows.at(-1)).toMatchObject({ id: 'unsorted', items: [photo] });
  });

  it('drops rows with no matches while filtering', () => {
    const rows = groupRows(closet, [shirt], true);
    expect(rows.map((r) => r.id)).toEqual(['tops']);
  });
});

describe('frontIndex', () => {
  const items = [item('tops'), item('tops'), item('tops'), item('tops')];
  it('starts in the middle', () => expect(frontIndex(items, undefined)).toBe(1));
  it('remembers the front card', () => expect(frontIndex(items, items[3].id)).toBe(3));
  it('falls back to the middle when that card is gone', () => expect(frontIndex(items, 'gone')).toBe(1));
});

describe('clampIndex', () => {
  it('stays inside the row', () => {
    expect(clampIndex(-1, 5)).toBe(0);
    expect(clampIndex(9, 5)).toBe(4);
    expect(clampIndex(2, 5)).toBe(2);
  });
});

describe('poseFor', () => {
  it('keeps the front card flat and on top', () => {
    expect(poseFor(0)).toEqual({ x: 0, rotate: 0, depth: 0, zIndex: 100 });
  });
  it('turns side cards toward the front card, nearer ones on top', () => {
    expect(poseFor(-1)).toMatchObject({ x: -72, rotate: 55 });
    expect(poseFor(2)).toMatchObject({ x: 102, rotate: -55 });
    expect(poseFor(1).zIndex).toBeGreaterThan(poseFor(2).zIndex);
  });
});

describe('swipeSteps', () => {
  it('ignores taps', () => expect(swipeSteps(10)).toBe(0));
  it('moves at least one card, against the swipe', () => {
    expect(swipeSteps(-30)).toBe(1);
    expect(swipeSteps(30)).toBe(-1);
    expect(swipeSteps(-130)).toBe(3);
  });
});
