/**
 * Closet filters. Tags of the same kind combine with OR (Blue or Red),
 * different kinds combine with AND (Blue or Red, and Work).
 */
import type { Item } from './db';
import { CATEGORIES, OCCASIONS, WARMTH } from './tags';
import { categories, presetColors } from './templates';

export type FilterKind = 'category' | 'color' | 'warmth' | 'occasion' | 'rain';
export const FILTER_KINDS: FilterKind[] = ['category', 'color', 'warmth', 'occasion', 'rain'];

export type ClosetFilters = Record<FilterKind, string[]>;

export const UNTAGGED = 'untagged';
export const CUSTOM = 'Custom';
export const RAIN_SAFE = 'rain-safe';

export const emptyFilters = (): ClosetFilters => ({ category: [], color: [], warmth: [], occasion: [], rain: [] });

const kindLabel: Record<FilterKind, string> = {
  category: 'Category',
  color: 'Color',
  warmth: 'Warmth',
  occasion: 'Occasion',
  rain: 'Rain',
};

const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The tag values an item has for one kind. */
function valuesOf(item: Item, kind: FilterKind): string[] {
  switch (kind) {
    case 'category':
      return [item.category ?? UNTAGGED];
    case 'color':
      return item.category && item.colorName ? [item.colorName] : [];
    case 'warmth':
      return item.category && item.warmth ? [item.warmth] : [];
    case 'occasion':
      return item.occasions;
    case 'rain':
      return item.rainSafe ? [RAIN_SAFE] : [];
  }
}

export function matchesFilters(item: Item, f: ClosetFilters): boolean {
  return FILTER_KINDS.every((kind) => {
    const picked = f[kind];
    return picked.length === 0 || valuesOf(item, kind).some((v) => picked.includes(v));
  });
}

export function applyFilters(items: Item[], f: ClosetFilters): Item[] {
  return selectedCount(f) === 0 ? items : items.filter((i) => matchesFilters(i, f));
}

export interface FilterOption {
  value: string;
  label: string;
  count: number;
  /** A hex color, or "custom" for the multicolor swatch. Color options only. */
  swatch?: string;
}
export interface FilterGroup {
  kind: FilterKind;
  label: string;
  options: FilterOption[];
}

/** Every value a kind can have, in display order. */
function knownValues(kind: FilterKind): { value: string; label: string; swatch?: string }[] {
  switch (kind) {
    case 'category':
      return [...categories.map((c) => ({ value: c.id, label: c.label })), { value: UNTAGGED, label: 'Untagged' }];
    case 'color':
      return [
        ...presetColors.map((c) => ({ value: c.name, label: c.name, swatch: c.hex })),
        { value: CUSTOM, label: CUSTOM, swatch: 'custom' },
      ];
    case 'warmth':
      return WARMTH.map((w) => ({ value: w, label: capitalize(w) }));
    case 'occasion':
      return OCCASIONS.map((o) => ({ value: o, label: capitalize(o) }));
    case 'rain':
      return [{ value: RAIN_SAFE, label: 'Good in the rain' }];
  }
}

/**
 * The filter groups for this closet, each option with its item count.
 * Options no item has are left out, unless they are selected (so they can be cleared).
 */
export function filterOptions(items: Item[], f: ClosetFilters): FilterGroup[] {
  return FILTER_KINDS.map((kind) => {
    const counts = new Map<string, number>();
    for (const item of items) for (const v of new Set(valuesOf(item, kind))) counts.set(v, (counts.get(v) ?? 0) + 1);
    const known = knownValues(kind);
    const extra = [...counts.keys()]
      .filter((v) => !known.some((k) => k.value === v))
      .sort()
      .map((v) => ({ value: v, label: v }));
    const options = [...known, ...extra]
      .map((o) => ({ ...o, count: counts.get(o.value) ?? 0 }))
      .filter((o) => o.count > 0 || f[kind].includes(o.value));
    return { kind, label: kindLabel[kind], options };
  });
}

/** A label for a selected value, for the pills under the Filters button. */
export function optionLabel(kind: FilterKind, value: string): string {
  return knownValues(kind).find((o) => o.value === value)?.label ?? value;
}

export function toggle(f: ClosetFilters, kind: FilterKind, value: string): ClosetFilters {
  const on = f[kind].includes(value);
  return { ...f, [kind]: on ? f[kind].filter((v) => v !== value) : [...f[kind], value] };
}

export function selectedCount(f: ClosetFilters): number {
  return FILTER_KINDS.reduce((n, k) => n + f[k].length, 0);
}

const STORAGE_KEY = 'closet-filters';
const validCategory = [...CATEGORIES, UNTAGGED] as string[];

/** Filters kept for this tab, so opening an item and coming back keeps them. Bad data gives no filters. */
export function loadFilters(storage: Pick<Storage, 'getItem'> | undefined = globalThis.sessionStorage): ClosetFilters {
  const f = emptyFilters();
  try {
    const raw = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return f;
    for (const kind of FILTER_KINDS) {
      const list = (raw as Record<string, unknown>)[kind];
      if (Array.isArray(list)) f[kind] = [...new Set(list.filter((v): v is string => typeof v === 'string'))];
    }
    f.category = f.category.filter((v) => validCategory.includes(v));
  } catch {
    return emptyFilters();
  }
  return f;
}

export function saveFilters(f: ClosetFilters, storage: Pick<Storage, 'setItem'> | undefined = globalThis.sessionStorage) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(f));
  } catch {
    // Private mode or full storage: filters just won't survive navigation.
  }
}
