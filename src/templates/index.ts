import type { Category, Occasion, Slot, Warmth } from '../db';

export type ShapeId =
  | 'tee' | 'sweater' | 'jeans' | 'skirt' | 'dress' | 'sneakers' | 'jacket'
  | 'bag' | 'glasses' | 'jewelry';

export interface Shape {
  id: ShapeId;
  /** Default item name. Never includes the color, which is its own tag. */
  name: string;
  /** One SVG path in a 100×100 box, filled with the item's color. */
  d: string;
  category: Category;
  slot: Slot;
  warmth: Warmth;
  occasions: Occasion[];
  rainSafe: boolean;
}

export const shapes: Shape[] = [
  { id: 'tee', name: 'Tee', category: 'tops', slot: 'top', warmth: 'light', occasions: ['casual', 'sport'], rainSafe: false,
    d: 'M32 14 L42 10 Q50 18 58 10 L68 14 L88 30 L79 42 L70 36 V88 H30 V36 L21 42 L12 30 Z' },
  { id: 'sweater', name: 'Sweater', category: 'tops', slot: 'top', warmth: 'heavy', occasions: ['casual', 'work'], rainSafe: false,
    d: 'M32 14 L42 10 Q50 16 58 10 L68 14 L84 40 L86 80 H76 L70 44 V88 H30 V44 L24 80 H14 L16 40 Z' },
  { id: 'jeans', name: 'Jeans', category: 'bottoms', slot: 'bottom', warmth: 'medium', occasions: ['casual'], rainSafe: false,
    d: 'M30 10 H70 L76 90 H56 L50 38 L44 90 H24 Z' },
  { id: 'skirt', name: 'Skirt', category: 'bottoms', slot: 'bottom', warmth: 'light', occasions: ['casual', 'work'], rainSafe: false,
    d: 'M34 16 H66 L82 84 H18 Z' },
  { id: 'dress', name: 'Dress', category: 'dresses', slot: 'onepiece', warmth: 'light', occasions: ['casual', 'formal'], rainSafe: false,
    d: 'M40 8 H60 L62 32 L80 90 H20 L38 32 Z' },
  { id: 'sneakers', name: 'Sneakers', category: 'shoes', slot: 'shoes', warmth: 'medium', occasions: ['casual', 'sport'], rainSafe: false,
    d: 'M8 62 Q10 46 28 46 L44 52 Q60 56 76 58 Q92 60 92 72 V78 H8 Z' },
  { id: 'jacket', name: 'Jacket', category: 'jackets', slot: 'outer', warmth: 'heavy', occasions: ['casual', 'work'], rainSafe: true,
    d: 'M30 12 L42 8 L50 20 L58 8 L70 12 L86 40 L88 84 H76 L72 46 V90 H28 V46 L24 84 H12 L14 40 Z' },
  { id: 'bag', name: 'Bag', category: 'accessories', slot: 'accessory', warmth: 'light', occasions: ['casual', 'work'], rainSafe: false,
    d: 'M34 40 Q34 16 50 16 Q66 16 66 40 L60 40 Q60 22 50 22 Q40 22 40 40 Z M16 40 H84 L78 86 H22 Z' },
  { id: 'glasses', name: 'Glasses', category: 'accessories', slot: 'accessory', warmth: 'light', occasions: ['casual', 'work', 'formal', 'sport'], rainSafe: true,
    d: 'M6 50 A17 17 0 1 0 40 50 A17 17 0 1 0 6 50 Z M60 50 A17 17 0 1 0 94 50 A17 17 0 1 0 60 50 Z M38 45 H62 V51 H38 Z' },
  { id: 'jewelry', name: 'Jewelry', category: 'accessories', slot: 'accessory', warmth: 'light', occasions: ['work', 'formal'], rainSafe: true,
    d: 'M18 18 Q50 72 82 18 L87 21 Q50 82 13 21 Z M43 64 H57 L50 82 Z' },
];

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
