/**
 * Tag vocabulary and validation, shared by the app and the Worker (worker/index.ts).
 * Keep this file free of browser-only and Worker-only APIs.
 */
import type { Category, Item, Occasion, Slot, Warmth, Weather } from './db';
import { presetColors } from './templates';

export const CATEGORIES: Category[] = ['tops', 'bottoms', 'dresses', 'shoes', 'jackets', 'hosiery', 'accessories'];
export const WARMTH: Warmth[] = ['light', 'medium', 'heavy'];
export const OCCASIONS: Occasion[] = ['casual', 'work', 'formal', 'sport'];
export const WEATHERS: Weather[] = ['hot', 'mild', 'cold', 'rain'];
export const COLOR_NAMES = presetColors.map((c) => c.name);

export const slotFor: Record<Category, Slot> = {
  tops: 'top',
  bottoms: 'bottom',
  dresses: 'onepiece',
  shoes: 'shoes',
  jackets: 'outer',
  hosiery: 'hosiery',
  accessories: 'accessory',
};

/** What AI tagging returned: tags, or why there are none (the app then falls back to manual tags). */
export type TagResult =
  | { ok: true; tags: Tags }
  | { ok: false; reason: 'off' | 'passcode' | 'offline' | 'unavailable' | 'busy'; message: string };

export interface Tags {
  name: string;
  category?: Category;
  colorName: string; // a preset name, or "Custom"
  hex: string;
  warmth: Warmth;
  occasions: Occasion[];
  rainSafe: boolean;
}

const COLOR_WORDS = [
  ...COLOR_NAMES,
  'navy', 'olive', 'tan', 'violet', 'lilac', 'cream', 'ivory', 'khaki', 'burgundy', 'maroon',
  'teal', 'gold', 'silver', 'charcoal', 'denim', 'light', 'dark', 'pale', 'bright', 'multicolor', 'multicolored',
];
const colorWordRe = new RegExp(`\\b(${COLOR_WORDS.join('|')})\\b`, 'gi');

/** Item names never include the color, which is its own tag. */
export function cleanName(raw: unknown, category?: Category): string {
  const name = String(raw ?? '')
    .replace(colorWordRe, '')
    .replace(/[^\p{L}\p{N}' -]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 30);
  if (name) return name[0].toUpperCase() + name.slice(1);
  return category ? defaultName[category] : 'Item';
}

const defaultName: Record<Category, string> = {
  tops: 'Top',
  bottoms: 'Bottoms',
  dresses: 'Dress',
  shoes: 'Shoes',
  jackets: 'Jacket',
  hosiery: 'Hosiery',
  accessories: 'Accessory',
};

/** Turns an untrusted AI reply into valid tags. Anything unknown falls back to a safe default. */
export function validateTags(raw: unknown): Tags {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const category = CATEGORIES.includes(r.category as Category) ? (r.category as Category) : undefined;
  const preset = presetColors.find((c) => c.name.toLowerCase() === String(r.color ?? '').toLowerCase());
  const hex = typeof r.hex === 'string' && /^#[0-9a-f]{6}$/i.test(r.hex) ? r.hex.toLowerCase() : '#9a9d9f';
  const occasions = Array.isArray(r.occasions)
    ? OCCASIONS.filter((o) => (r.occasions as unknown[]).includes(o))
    : [];
  return {
    name: cleanName(r.name, category),
    category,
    colorName: preset ? preset.name : 'Custom',
    hex: preset ? preset.hex : hex,
    warmth: WARMTH.includes(r.warmth as Warmth) ? (r.warmth as Warmth) : 'medium',
    occasions: occasions.length ? occasions : ['casual'],
    rainSafe: r.rainSafe === true,
  };
}

const TAG_FIELDS = ['name', 'category', 'colorName', 'warmth', 'occasions', 'rainSafe'] as const;

/** Tag fields that differ between two versions (for Item.editedFields). */
export function changedFields(before: Tags, after: Tags): string[] {
  return TAG_FIELDS.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}

/** The item fields a tag form controls. Needs a category (the form won't save without one). */
export function tagsToItemFields(t: Tags) {
  const category = t.category!;
  return {
    name: t.name || defaultName[category],
    category,
    slot: slotFor[category],
    color: t.hex,
    colorName: t.colorName,
    warmth: t.warmth,
    occasions: [...t.occasions],
    rainSafe: t.rainSafe,
  };
}

/** A saved item as form values. Untagged photos start with an empty name and Grey. */
export function itemToTags(item: Item): Tags {
  return {
    name: item.category ? item.name : '',
    category: item.category,
    colorName: item.colorName ?? 'Grey',
    hex: item.color ?? '#9a9d9f',
    warmth: item.warmth ?? 'medium',
    occasions: [...item.occasions],
    rainSafe: item.rainSafe,
  };
}
