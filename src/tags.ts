/**
 * Tag vocabulary and validation, shared by the app and the Worker (worker/index.ts).
 * Keep this file free of browser-only and Worker-only APIs.
 */
import type { Category, Occasion, Slot, Warmth } from './db';
import { presetColors } from './templates';

export const CATEGORIES: Category[] = ['tops', 'bottoms', 'dresses', 'shoes', 'jackets', 'accessories'];
export const WARMTH: Warmth[] = ['light', 'medium', 'heavy'];
export const OCCASIONS: Occasion[] = ['casual', 'work', 'formal', 'sport'];
export const COLOR_NAMES = presetColors.map((c) => c.name);

export const slotFor: Record<Category, Slot> = {
  tops: 'top',
  bottoms: 'bottom',
  dresses: 'onepiece',
  shoes: 'shoes',
  jackets: 'outer',
  accessories: 'accessory',
};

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
