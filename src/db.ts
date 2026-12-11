import Dexie, { type EntityTable, type Table } from 'dexie';
import type { ShapeId } from './templates';
import type { Tags, TagResult } from './tags';

export interface Photo {
  id: number;
  image: Blob;
  /** Small copy for the closet grid. Photos saved before Milestone 5 have none. */
  thumb?: Blob;
  createdAt: number;
}

export type Category = 'tops' | 'bottoms' | 'dresses' | 'shoes' | 'jackets' | 'hosiery' | 'accessories';
/** Where an item goes in an outfit (used by the Milestone 4 rules). */
export type Slot = 'top' | 'bottom' | 'onepiece' | 'shoes' | 'outer' | 'hosiery' | 'accessory';
export type Warmth = 'light' | 'medium' | 'heavy';
export type Occasion = 'casual' | 'work' | 'formal' | 'sport';

export interface Item {
  /** UUID, so items can sync to a server later without renumbering. */
  id: string;
  createdAt: number;
  updatedAt: number;
  source: 'template' | 'photo';
  shape?: ShapeId; // template items
  photoId?: number; // photo items
  /** Unknown for photos until they are tagged (Milestones 5–6). */
  category?: Category;
  slot?: Slot;
  color?: string; // hex
  colorName?: string; // preset name or "Custom"; never part of `name`
  warmth?: Warmth;
  occasions: Occasion[];
  rainSafe: boolean;
  name: string;
  /** Fields the user changed by hand, so AI tags never overwrite them. */
  editedFields: string[];
}

export type Weather = 'hot' | 'mild' | 'cold' | 'rain';

/** A thumbs up or down on a suggested outfit. */
export interface Feedback {
  id: number;
  itemIds: string[];
  vote: 1 | -1;
  occasion: Occasion;
  weather: Weather;
  date: number;
  /** Which picked the card (the Gemini experiment). Missing on votes from before it. */
  pickedBy?: PickedBy;
  /** The card's place in the rules' shortlist, 1 = the rules' own first choice. */
  ruleRank?: number;
}

export type PickedBy = 'ai' | 'rules';

/** Two items that should never be suggested together. Stored with a < b. */
export interface NeverPair {
  a: string;
  b: string;
}

export interface Outfit {
  id: string; // UUID
  updatedAt: number;
  savedAt: number;
  itemIds: string[];
  occasion: Occasion;
  weather: Weather;
  colorPref?: string;
  /** Not indexed, so no new Dexie version: see Feedback. */
  pickedBy?: PickedBy;
  ruleRank?: number;
}

/**
 * A photo from a batch upload, prepared and waiting for you to check its tags.
 * Kept on the phone so a batch survives the app being closed. Deleted once saved or skipped.
 */
export interface Draft {
  id: string; // UUID
  /** Review order: the order the photos were picked. */
  order: number;
  createdAt: number;
  image: Blob; // up to 1600 px, becomes the Photo
  thumb: Blob; // up to 400 px
  small: Blob; // up to 768 px, sent for AI tagging
  center: string; // fallback color when AI can't tag
  status: 'tagging' | 'ready';
  /** Set once ready: what AI said (or why it couldn't), and the tags the form starts from. */
  result?: TagResult;
  suggested?: Tags;
}

export const db = new Dexie('virtual-closet') as Dexie & {
  photos: EntityTable<Photo, 'id'>;
  items: EntityTable<Item, 'id'>;
  feedback: EntityTable<Feedback, 'id'>;
  neverPair: Table<NeverPair, [string, string]>;
  outfits: EntityTable<Outfit, 'id'>;
  drafts: EntityTable<Draft, 'id'>;
};

db.version(1).stores({ photos: '++id, createdAt' });

// Version 2 adds items. Every photo saved before this becomes an untagged item.
db.version(2)
  .stores({ photos: '++id, createdAt', items: 'id, createdAt, updatedAt, category' })
  .upgrade(async (tx) => {
    const photos: Photo[] = await tx.table('photos').toArray();
    await tx.table('items').bulkAdd(photos.map((p) => photoItem(p.id, p.createdAt)));
  });

// Version 3 adds outfit feedback, never-pair rules and saved outfits.
db.version(3).stores({
  photos: '++id, createdAt',
  items: 'id, createdAt, updatedAt, category',
  feedback: '++id, date',
  neverPair: '[a+b]',
  outfits: 'id, savedAt',
});

// Version 4 adds drafts for batch photo uploads. Nothing else changes.
db.version(4).stores({
  photos: '++id, createdAt',
  items: 'id, createdAt, updatedAt, category',
  feedback: '++id, date',
  neverPair: '[a+b]',
  outfits: 'id, savedAt',
  drafts: 'id, order',
});

export function pairKey(x: string, y: string): NeverPair {
  return x < y ? { a: x, b: y } : { a: y, b: x };
}

export function photoItem(photoId: number, createdAt = Date.now()): Item {
  return {
    id: crypto.randomUUID(),
    createdAt,
    updatedAt: createdAt,
    source: 'photo',
    photoId,
    occasions: [],
    rainSafe: false,
    name: 'Untagged item',
    editedFields: [],
  };
}

export async function deleteItem(item: Item) {
  await db.transaction('rw', db.items, db.photos, async () => {
    await db.items.delete(item.id);
    if (item.photoId != null) await db.photos.delete(item.photoId);
  });
}
