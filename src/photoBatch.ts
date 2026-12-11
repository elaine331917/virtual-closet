/**
 * Batch photo uploads: prepare each photo on the phone, tag it with AI in the background,
 * and keep it as a draft until you save or skip it. Drafts live in IndexedDB, so a batch
 * survives the app being closed; the queue and counters below live only while the page is open.
 */
import { db, type Draft, type Item, type Photo } from './db';
import { processPhoto } from './photo';
import { tagPhoto, type TagResult } from './ai';
import { nearestColor } from './color';
import { changedFields, tagsToItemFields, type Tags } from './tags';
import { TagQueue } from './batch';

/** Photos per batch. Each is one Gemini call, so a full batch stays under Gemini's 15 requests a minute. */
export const MAX_BATCH = 10;

export interface Progress {
  /** True once a batch was started or continued since the page opened. Drafts found otherwise are from an earlier visit. */
  active: boolean;
  /** Photos still being resized. */
  preparing: number;
  /** Photos saved or skipped in this batch. */
  done: number;
  added: number;
  /** Picked over the limit and left out. */
  leftOut: number;
  /** Photos that couldn't be opened or stored. */
  failed: number;
}

const empty: Progress = { active: false, preparing: 0, done: 0, added: 0, leftOut: 0, failed: 0 };
let progress = empty;
/** Bumped by Discard, so photos still being prepared from the discarded batch are dropped. */
let generation = 0;
const listeners = new Set<() => void>();

function update(change: Partial<Progress> | ((p: Progress) => Partial<Progress>)) {
  progress = { ...progress, ...(typeof change === 'function' ? change(progress) : change) };
  listeners.forEach((l) => l());
}

/** For useSyncExternalStore. */
export const progressStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  get: () => progress,
};

/** The tags the form starts from when AI couldn't tag: the color from the middle of the photo. */
export function fallbackTags(center: string): Tags {
  return { name: '', ...nearestColor(center), warmth: 'medium', occasions: ['casual'], rainSafe: false };
}

const queue = new TagQueue({
  tag: tagPhoto,
  async onDone(id, result: TagResult) {
    const draft = await db.drafts.get(id);
    // Skipped or discarded while it was tagging, or you chose to fill in the tags yourself.
    if (!draft || draft.status !== 'tagging') return;
    await db.drafts.update(id, { status: 'ready', result, suggested: result.ok ? result.tags : fallbackTags(draft.center) });
  },
});

/** Starts a batch, or adds to the one in progress, up to MAX_BATCH photos waiting. */
export async function addFiles(files: File[], waiting: number) {
  const room = Math.max(0, MAX_BATCH - waiting - progress.preparing);
  const take = files.slice(0, room);
  update((p) => ({
    ...(waiting === 0 && p.preparing === 0 ? { done: 0, added: 0, failed: 0 } : {}),
    active: true,
    preparing: p.preparing + take.length,
    leftOut: files.length - take.length,
  }));
  const start = Date.now();
  const gen = generation;
  // One at a time: decoding several full-size photos at once can run Safari on iPhone out of memory.
  for (const [i, file] of take.entries()) {
    try {
      const photo = await processPhoto(file);
      if (gen !== generation) return;
      const draft: Draft = { id: crypto.randomUUID(), order: start + i, createdAt: start, ...photo, status: 'tagging' };
      await db.drafts.add(draft);
      queue.add(draft.id, draft.small);
    } catch (err) {
      console.error('could not add photo', err);
      update((p) => ({ failed: p.failed + 1 }));
    } finally {
      if (gen === generation) update((p) => ({ preparing: p.preparing - 1 }));
    }
  }
}

/** Picks up drafts from an earlier visit: any that were still tagging are tagged again. */
export function continueBatch(drafts: Draft[]) {
  update({ active: true });
  for (const d of drafts) if (d.status === 'tagging' && !queue.has(d.id)) queue.add(d.id, d.small);
}

/** Tags drafts again, e.g. after you enter the passcode. The first one goes to the front of the line. */
export async function retag(drafts: Draft[]) {
  await db.drafts.bulkUpdate(drafts.map((d) => ({ key: d.id, changes: { status: 'tagging' as const } })));
  drafts.forEach((d, i) => queue.add(d.id, d.small, { front: i === 0 }));
}

/** Stops waiting for AI on this photo, e.g. while AI is busy, and starts from the fallback tags. */
export async function tagManually(draft: Draft) {
  queue.remove(draft.id);
  await db.drafts.update(draft.id, {
    status: 'ready',
    result: { ok: false, reason: 'unavailable', message: 'Fill in the tags yourself, or try AI again.' },
    suggested: fallbackTags(draft.center),
  });
}

/** Saves a draft as a closet item. Fields you changed from the suggestion are marked so AI never overwrites them. */
export async function saveDraft(draft: Draft, tags: Tags) {
  const now = Date.now();
  await db.transaction('rw', db.photos, db.items, db.drafts, async () => {
    const photoId = await db.photos.add({ image: draft.image, thumb: draft.thumb, createdAt: now } as Photo);
    const item: Item = {
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
      source: 'photo',
      photoId,
      ...tagsToItemFields(tags),
      editedFields: changedFields(draft.suggested ?? tags, tags),
    };
    await db.items.add(item);
    await db.drafts.delete(draft.id);
  });
  update((p) => ({ done: p.done + 1, added: p.added + 1 }));
}

export async function skipDraft(draft: Draft) {
  queue.remove(draft.id);
  await db.drafts.delete(draft.id);
  update((p) => ({ done: p.done + 1 }));
}

/** Throws away every unsaved photo in the batch. The originals stay in the phone's photo library. */
export async function discardBatch() {
  generation++;
  queue.clear();
  await db.drafts.clear();
  update(empty);
}

/** Clears the "Added N items" summary once you've seen it. */
export function finishBatch() {
  update(empty);
}
