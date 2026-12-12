import type { Category, Occasion, Slot, Warmth } from '../db';

/** Saved on items, so ids never change: 'tee' is now named Shirt and 'jeans' is now named Pants. */
export type ShapeId =
  | 'tee' | 'sweater' | 'jeans' | 'shorts' | 'skirt' | 'dress' | 'sneakers' | 'boots' | 'jacket'
  | 'bag' | 'glasses' | 'jewelry';

export interface Shape {
  id: ShapeId;
  /** Default item name. Never includes the color, which is its own tag. */
  name: string;
  /** One SVG path in a 100×100 box, filled with the item's color. */
  d: string;
  /** Seams, laces and other details, drawn as lines over `d`. */
  lines?: string;
  /** No longer offered on the Add page, but saved items still use it. */
  retired?: true;
  category: Category;
  slot: Slot;
  warmth: Warmth;
  occasions: Occasion[];
  rainSafe: boolean;
}

/** Every shape an item can have. The Add page offers `templates`, which leaves out the retired ones. */
const shapes: Shape[] = [
  { id: 'tee', name: 'Shirt', category: 'tops', slot: 'top', warmth: 'light', occasions: ['casual', 'sport'], rainSafe: false,
    d: 'M32 14 L42 10 Q50 18 58 10 L68 14 L88 30 L79 42 L70 36 V88 H30 V36 L21 42 L12 30 Z' },
  { id: 'sweater', name: 'Sweater', category: 'tops', slot: 'top', warmth: 'heavy', occasions: ['casual', 'work'], rainSafe: false,
    d: 'M32 14 L42 10 Q50 16 58 10 L68 14 L84 40 L86 80 H76 L70 44 V88 H30 V44 L24 80 H14 L16 40 Z' },
  { id: 'jeans', name: 'Pants', category: 'bottoms', slot: 'bottom', warmth: 'medium', occasions: ['casual', 'work'], rainSafe: false,
    d: 'M30 10 H70 L76 90 H56 L50 38 L44 90 H24 Z' },
  { id: 'shorts', name: 'Shorts', category: 'bottoms', slot: 'bottom', warmth: 'light', occasions: ['casual', 'sport'], rainSafe: false,
    d: 'M27 28 H73 L84 62 L53 74 L50 66 L47 74 L16 62 Z',
    lines: 'M24.4 36 H75.6 M50 36 V66' },
  { id: 'skirt', name: 'Skirt', category: 'bottoms', slot: 'bottom', warmth: 'light', occasions: ['casual', 'work'], rainSafe: false,
    d: 'M34 16 H66 L82 84 H18 Z' },
  { id: 'dress', name: 'Dress', category: 'dresses', slot: 'onepiece', warmth: 'light', occasions: ['casual', 'formal'], rainSafe: false,
    d: 'M39 12 Q50 24 61 12 C70 8 81 14 80 25 C79 32 74 35 69 34 L65 30 L63 48 L82 90 H18 L37 48 L35 30 L31 34 C26 35 21 32 20 25 C19 14 30 8 39 12 Z',
    lines: 'M61 12 Q67 20 65 30 M39 12 Q33 20 35 30 M37 48 H63' },
  { id: 'sneakers', name: 'Sneakers', category: 'shoes', slot: 'shoes', warmth: 'medium', occasions: ['casual', 'sport'], rainSafe: false,
    d: 'M10 34 Q17 40 26 38 Q34 36 38 27 L47 30 L64 49 Q70 55 80 56 Q94 58 94 70 V76 Q94 80 90 80 H12 Q8 80 8 76 V62 Q12 48 10 34 Z',
    lines: 'M8 69 H94 M44 43 L54 37 M51 50 L60 44 M78 56 Q72 61 73 69' },
  { id: 'boots', name: 'Boots', category: 'shoes', slot: 'shoes', warmth: 'medium', occasions: ['casual', 'work'], rainSafe: true,
    d: 'M28 10 H60 L58 48 Q60 56 72 58 Q90 61 90 77 V88 H58 L50 83 H46 V88 H24 V77 Q29 50 28 10 Z',
    lines: 'M24 77 H90 M28 20 H60' },
  { id: 'jacket', name: 'Jacket', category: 'jackets', slot: 'outer', warmth: 'heavy', occasions: ['casual', 'work'], rainSafe: true,
    d: 'M42 10 H58 L74 19 Q79 22 81 30 L88 80 H77 L71 42 V88 H57 V38 L55 16 H45 L43 38 V88 H29 V42 L23 80 H12 L19 30 Q21 22 26 19 Z',
    lines: 'M45 16 L36 25 L43 40 M55 16 L64 25 L57 40 M32 65 H39 M61 65 H68' },
  { id: 'bag', name: 'Bag', category: 'accessories', slot: 'accessory', warmth: 'light', occasions: ['casual', 'work'], rainSafe: false,
    d: 'M34 40 Q34 16 50 16 Q66 16 66 40 L60 40 Q60 22 50 22 Q40 22 40 40 Z M16 40 H84 L78 86 H22 Z' },
  { id: 'glasses', retired: true, name: 'Glasses', category: 'accessories', slot: 'accessory', warmth: 'light', occasions: ['casual', 'work', 'formal', 'sport'], rainSafe: true,
    d: 'M6 50 A17 17 0 1 0 40 50 A17 17 0 1 0 6 50 Z M60 50 A17 17 0 1 0 94 50 A17 17 0 1 0 60 50 Z M38 45 H62 V51 H38 Z' },
  { id: 'jewelry', retired: true, name: 'Jewelry', category: 'accessories', slot: 'accessory', warmth: 'light', occasions: ['work', 'formal'], rainSafe: true,
    d: 'M18 18 Q50 72 82 18 L87 21 Q50 82 13 21 Z M43 64 H57 L50 82 Z' },
];

export const templates = shapes.filter((s) => !s.retired);

export const shapeById = Object.fromEntries(shapes.map((s) => [s.id, s])) as Record<ShapeId, Shape>;

export const presetColors: { name: string; hex: string }[] = [
  { name: 'Black', hex: '#2b2b2b' },
  { name: 'White', hex: '#f7f7f4' },
  { name: 'Grey', hex: '#9a9d9f' },
  { name: 'Beige', hex: '#d8c7a5' },
  { name: 'Brown', hex: '#6b4a32' },
  { name: 'Red', hex: '#b23a3a' },
  { name: 'Pink', hex: '#e8a0b8' },
  { name: 'Orange', hex: '#e07b39' },
  { name: 'Yellow', hex: '#e8c547' },
  { name: 'Green', hex: '#4f7a55' },
  { name: 'Blue', hex: '#4a6fa5' },
  { name: 'Purple', hex: '#7a4fa0' },
];

export const categories: { id: Category; label: string }[] = [
  { id: 'tops', label: 'Tops' },
  { id: 'bottoms', label: 'Bottoms' },
  { id: 'dresses', label: 'Dresses' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'jackets', label: 'Jackets' },
  { id: 'hosiery', label: 'Hosiery' },
  { id: 'accessories', label: 'Accessories' },
];
