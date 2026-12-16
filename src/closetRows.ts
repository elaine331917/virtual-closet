/**
 * The Closet screen's rows: items grouped like a real closet (clothes on rods, shoes and accessories on
 * shelves), each row a stack of overlapping cards you flip through.
 */
import type { Category, Item } from './db';

export type RowId = 'tops' | 'bottoms' | 'dresses' | 'feet' | 'accessories' | 'unsorted';

export interface RowDef {
  id: RowId;
  label: string;
  categories: (Category | undefined)[];
  /** Clothes hang from a rod as cards you flip through; everything else stands on a shelf that scrolls. */
  hanging: boolean;
  /** Shown when the closet has nothing for this row. */
  empty: string;
}

export const ROWS: RowDef[] = [
  { id: 'tops', label: 'Tops & outerwear', categories: ['tops', 'jackets'], hanging: true, empty: 'No tops yet' },
  { id: 'bottoms', label: 'Bottoms', categories: ['bottoms'], hanging: true, empty: 'No bottoms yet' },
  { id: 'dresses', label: 'Dresses', categories: ['dresses'], hanging: true, empty: 'No dresses yet' },
  { id: 'feet', label: 'Shoes & hosiery', categories: ['shoes', 'hosiery'], hanging: false, empty: 'No shoes yet' },
  { id: 'accessories', label: 'Accessories', categories: ['accessories'], hanging: false, empty: 'No accessories yet' },
  // Photos waiting for tags. This row only shows when it has items.
  { id: 'unsorted', label: 'Not sorted yet', categories: [undefined], hanging: false, empty: '' },
];

export interface Row extends RowDef {
  items: Item[];
}

/**
 * Splits items into rows, keeping their order. Within a row, items of the row's first category come
 * first (shirts before jackets, shoes before hosiery). Filtered-out rows are dropped while filters are on;
 * rows the closet has nothing for stay, so they can say so, except "Not sorted yet".
 */
export function groupRows(all: Item[], shown: Item[], filtering: boolean): Row[] {
  return ROWS.flatMap((def) => {
    const inRow = (i: Item) => def.categories.includes(i.category);
    const rank = (i: Item) => def.categories.indexOf(i.category);
    const items = shown.filter(inRow).sort((a, b) => rank(a) - rank(b));
    const owned = all.some(inRow);
    // An empty row shows only when the closet has nothing for it and no filters are on.
    if (items.length === 0 && (filtering || owned || def.id === 'unsorted')) return [];
    return [{ ...def, items }];
  });
}

/** Which card is in front: the one remembered, else the middle one. */
export function frontIndex(items: Item[], frontId: string | undefined): number {
  const i = frontId ? items.findIndex((x) => x.id === frontId) : -1;
  return i >= 0 ? i : Math.floor((items.length - 1) / 2);
}

export const clampIndex = (i: number, count: number) => Math.max(0, Math.min(count - 1, i));

export interface Pose {
  /** Sideways offset from the row's middle, px. */
  x: number;
  /** Turn around the vertical axis, degrees: cards on the left face right, and the other way round. */
  rotate: number;
  /** Pushed back from the front card, px. */
  depth: number;
  zIndex: number;
}

/** Where a card sits when it is `offset` places from the front card (negative = to the left). */
export function poseFor(offset: number, tilt = 55): Pose {
  const away = Math.abs(offset);
  const side = Math.sign(offset);
  return {
    x: away === 0 ? 0 : side * (72 + (away - 1) * 30),
    rotate: away === 0 ? 0 : -side * tilt,
    depth: away === 0 ? 0 : -40,
    zIndex: 100 - away,
  };
}

/** How many cards a swipe of `dx` px moves, at least one once it counts as a swipe. 0 for a tap. */
export function swipeSteps(dx: number): number {
  if (Math.abs(dx) < 24) return 0;
  return -Math.sign(dx) * Math.max(1, Math.round(Math.abs(dx) / 40));
}

/** The wooden bar of a hanger, in its 112×32 drawing. Also clips the bar's wood grain. */
export const HANGER_BAR =
  'M10 28C30 19 46 18 56 18s26 1 46 10c1.5 2-.5 4.5-3 3.5C82 25.5 66 24.5 56 24.5S30 25.5 13 31.5c-2.5 1-4.5-1.5-3-3.5z';
