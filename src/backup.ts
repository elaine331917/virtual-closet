/**
 * Closet backups: one zip with closet.json (items, saved outfits, votes, never-pair rules, weather city)
 * and the photos. Importing merges: nothing is ever removed, and for an item or outfit that is both on the
 * phone and in the backup, the one edited last wins. Importing the same file twice changes nothing.
 * The AI passcode is never included.
 */
import { db, pairKey, type Feedback, type Item, type NeverPair, type Outfit, type Photo } from './db';
import { CATEGORIES, OCCASIONS, slotFor, WARMTH, WEATHERS } from './tags';
import { shapeById } from './templates';
import { getCity, setCity, type City } from './weather';
import { openZip, writeZip, type ZipInput, type ZipReader } from './zip';

const APP = 'virtual-closet';
/** Raise this when an older app could no longer read the file correctly. */
export const BACKUP_VERSION = 1;
const MANIFEST = 'closet.json';
const MAX_FILE = 64 * 1024 * 1024;

/** An item with paths into the zip instead of `photoId`, which is a counter that means something else on every phone. */
export type BackupItem = Omit<Item, 'photoId'> & { photo?: string; thumb?: string };
export type BackupVote = Omit<Feedback, 'id'>;

export interface Manifest {
  app: typeof APP;
  version: number;
  exportedAt: number;
  items: BackupItem[];
  outfits: Outfit[];
  feedback: BackupVote[];
  neverPair: NeverPair[];
  city: City | null;
}

/** What's on the phone, apart from photos. */
export interface ClosetData {
  items: Item[];
  outfits: Outfit[];
  feedback: Feedback[];
  neverPair: NeverPair[];
  city: City | null;
}

/** A problem to show as is. */
export class BackupError extends Error {}

// ── Export ──

/** `files` maps an item id to its photo paths. Items whose photo is gone keep their tags. */
export function buildManifest(data: ClosetData, files: Map<string, { photo: string; thumb?: string }>, now = Date.now()): Manifest {
  return {
    app: APP,
    version: BACKUP_VERSION,
    exportedAt: now,
    items: data.items.map(({ photoId: _, ...item }) => ({ ...item, ...files.get(item.id) })),
    outfits: data.outfits,
    feedback: data.feedback.map(({ id: _, ...vote }) => vote),
    neverPair: data.neverPair,
    city: data.city,
  };
}

async function readCloset(): Promise<ClosetData> {
  return db.transaction('r', db.items, db.outfits, db.feedback, db.neverPair, async () => ({
    items: await db.items.toArray(),
    outfits: await db.outfits.toArray(),
    feedback: await db.feedback.toArray(),
    neverPair: await db.neverPair.toArray(),
    city: getCity(),
  }));
}

export function backupFileName(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `virtual-closet-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.zip`;
}

export type OnProgress = (done: number, total: number) => void;

export async function exportBackup(onProgress: OnProgress): Promise<{ file: File; items: number }> {
  const data = await readCloset();
  const withPhoto = data.items.filter((i) => i.photoId != null);

  async function* entries(): AsyncGenerator<ZipInput> {
    const files = new Map<string, { photo: string; thumb?: string }>();
    for (const [n, item] of withPhoto.entries()) {
      onProgress(n + 1, withPhoto.length);
      const row = await db.photos.get(item.photoId!);
      if (!row) continue;
      const photo = `photos/${item.id}.jpg`;
      const thumb = row.thumb ? `thumbs/${item.id}.jpg` : undefined;
      yield { name: photo, data: row.image };
      if (row.thumb && thumb) yield { name: thumb, data: row.thumb };
      files.set(item.id, { photo, thumb });
    }
    yield { name: MANIFEST, data: new Blob([JSON.stringify(buildManifest(data, files), null, 1)]) };
  }

  const zip = await writeZip(entries());
  return { file: new File([zip], backupFileName(), { type: 'application/zip' }), items: data.items.length };
}

// ── Reading a backup. The file could be anything, so every record is checked. ──

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const isId = (x: unknown): x is string => typeof x === 'string' && /^[\w-]{1,64}$/.test(x);
const isTime = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const oneOf = <T extends string>(options: readonly T[], x: unknown): T | undefined => options.find((o) => o === x);
const text = (x: unknown, max: number) => (typeof x === 'string' && x ? x.slice(0, max) : undefined);

/** Leaves out keys that are undefined, so records match what the app itself saves. */
const compact = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

function parseItem(raw: unknown): BackupItem | null {
  if (!isObject(raw) || !isId(raw.id) || !isTime(raw.createdAt) || !isTime(raw.updatedAt)) return null;
  const source = oneOf(['template', 'photo'] as const, raw.source);
  const shape = typeof raw.shape === 'string' && Object.keys(shapeById).includes(raw.shape) ? (raw.shape as Item['shape']) : undefined;
  if (!source || (source === 'template' && !shape)) return null;
  const category = oneOf(CATEGORIES, raw.category);
  return compact<BackupItem>({
    id: raw.id,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    source,
    shape,
    category,
    slot: category && slotFor[category],
    color: typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : undefined,
    colorName: text(raw.colorName, 30),
    warmth: oneOf(WARMTH, raw.warmth),
    occasions: OCCASIONS.filter((o) => list(raw.occasions).includes(o)),
    rainSafe: raw.rainSafe === true,
    name: text(raw.name, 60) ?? 'Item',
    editedFields: list(raw.editedFields).filter((f): f is string => typeof f === 'string'),
    photo: text(raw.photo, 200),
    thumb: text(raw.thumb, 200),
  });
}

/** The part saved outfits and votes have in common. */
function parseWorn(raw: Raw) {
  const itemIds = list(raw.itemIds);
  const occasion = oneOf(OCCASIONS, raw.occasion);
  const weather = oneOf(WEATHERS, raw.weather);
  if (!itemIds.length || itemIds.length > 20 || !itemIds.every(isId) || !occasion || !weather) return null;
  return {
    itemIds: itemIds as string[],
    occasion,
    weather,
    pickedBy: oneOf(['ai', 'rules'] as const, raw.pickedBy),
    ruleRank: isTime(raw.ruleRank) ? raw.ruleRank : undefined,
  };
}

function parseOutfit(raw: unknown): Outfit | null {
  if (!isObject(raw) || !isId(raw.id) || !isTime(raw.savedAt) || !isTime(raw.updatedAt)) return null;
  const worn = parseWorn(raw);
  return worn && compact({ id: raw.id, updatedAt: raw.updatedAt, savedAt: raw.savedAt, ...worn, colorPref: text(raw.colorPref, 30) });
}

function parseVote(raw: unknown): BackupVote | null {
  if (!isObject(raw) || !isTime(raw.date) || (raw.vote !== 1 && raw.vote !== -1)) return null;
  const worn = parseWorn(raw);
  return worn && compact<BackupVote>({ ...worn, vote: raw.vote, date: raw.date });
}

function parsePair(raw: unknown): NeverPair | null {
  return isObject(raw) && isId(raw.a) && isId(raw.b) && raw.a !== raw.b ? pairKey(raw.a, raw.b) : null;
}

function parseCity(raw: unknown): City | null {
  if (!isObject(raw)) return null;
  const { lat, lon } = raw;
  const name = text(raw.name, 100);
  if (!name || typeof lat !== 'number' || typeof lon !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return null;
  return { name, label: text(raw.label, 200) ?? name, lat, lon, timezone: text(raw.timezone, 60) ?? 'auto' };
}

const newest = <T extends { id: string; updatedAt: number }>(rows: T[]): T[] => {
  const byId = new Map<string, T>();
  for (const r of rows) if (isNewer(r, byId.get(r.id))) byId.set(r.id, r);
  return [...byId.values()];
};

const NOT_A_BACKUP = 'That file isn’t a Virtual Closet backup.';

/** Checks closet.json. Records that don't make sense are left out and counted. */
export function parseManifest(raw: unknown): { manifest: Manifest; skipped: number } {
  if (!isObject(raw) || raw.app !== APP || typeof raw.version !== 'number' || !Array.isArray(raw.items)) throw new BackupError(NOT_A_BACKUP);
  if (raw.version > BACKUP_VERSION)
    throw new BackupError('This backup is from a newer version of the app. Close the app and open it again to update it, then try again.');

  let skipped = 0;
  const keep = <T>(rows: unknown, parse: (r: unknown) => T | null): T[] =>
    list(rows).flatMap((r) => {
      const ok = parse(r);
      if (!ok) skipped++;
      return ok ? [ok] : [];
    });
  const manifest: Manifest = {
    app: APP,
    version: raw.version,
    exportedAt: isTime(raw.exportedAt) ? raw.exportedAt : 0,
    items: newest(keep(raw.items, parseItem)),
    outfits: newest(keep(raw.outfits, parseOutfit)),
    feedback: keep(raw.feedback, parseVote),
    neverPair: keep(raw.neverPair, parsePair),
    city: parseCity(raw.city),
  };
  return { manifest, skipped };
}

export interface Backup {
  manifest: Manifest;
  skipped: number;
  zip: ZipReader;
  /** "closet/" if the zip was unpacked and packed again with its folder, otherwise "". */
  folder: string;
}

export async function readBackup(file: Blob): Promise<Backup> {
  let zip: ZipReader;
  let raw: unknown;
  let folder: string;
  try {
    zip = await openZip(file);
    const name = zip.names.find((n) => n === MANIFEST) ?? zip.names.find((n) => /^[^/]+\/closet\.json$/.test(n) && !n.startsWith('__MACOSX'));
    if (!name) throw new Error('no closet.json');
    folder = name.slice(0, -MANIFEST.length);
    raw = JSON.parse(new TextDecoder().decode(await zip.read(name, MAX_FILE)));
  } catch (err) {
    console.error('could not read backup', err);
    throw new BackupError(`${NOT_A_BACKUP} If it should be one, it may be damaged or not fully downloaded.`);
  }
  return { ...parseManifest(raw), zip, folder };
}

// ── Merge ──

export interface MergePlan {
  addItems: BackupItem[];
  updateItems: BackupItem[];
  addOutfits: Outfit[];
  updateOutfits: Outfit[];
  addFeedback: BackupVote[];
  addPairs: NeverPair[];
  city: City | null;
}

/** On a tie the phone's copy stays. */
const isNewer = (theirs: { updatedAt: number }, mine: { updatedAt: number } | undefined) => !mine || theirs.updatedAt > mine.updatedAt;

/** Votes have no UUID, but their time to the millisecond plus what was voted on is as good as one. */
const voteKey = (v: BackupVote) => [v.date, v.vote, v.occasion, v.weather, ...[...v.itemIds].sort()].join('|');

function newVotes(mine: BackupVote[], theirs: BackupVote[]): BackupVote[] {
  const seen = new Set(mine.map(voteKey));
  return theirs.filter((v) => {
    const key = voteKey(v);
    return !seen.has(key) && !!seen.add(key);
  });
}

/** What importing would change. */
export function planMerge(mine: ClosetData, theirs: Manifest): MergePlan {
  const split = <T extends { id: string; updatedAt: number }>(have: { id: string; updatedAt: number }[], rows: T[]) => {
    const byId = new Map(have.map((r) => [r.id, r]));
    return {
      add: rows.filter((r) => !byId.has(r.id)),
      update: rows.filter((r) => byId.has(r.id) && isNewer(r, byId.get(r.id))),
    };
  };
  const items = split(mine.items, theirs.items);
  const outfits = split(mine.outfits, theirs.outfits);
  const pairs = new Set(mine.neverPair.map((p) => `${p.a}|${p.b}`));
  return {
    addItems: items.add,
    updateItems: items.update,
    addOutfits: outfits.add,
    updateOutfits: outfits.update,
    addFeedback: newVotes(mine.feedback, theirs.feedback),
    addPairs: theirs.neverPair.filter((p) => !pairs.has(`${p.a}|${p.b}`) && !!pairs.add(`${p.a}|${p.b}`)),
    city: mine.city ? null : theirs.city,
  };
}

export const planFor = async (backup: Backup) => planMerge(await readCloset(), backup.manifest);

export const isEmptyPlan = (p: MergePlan) => Object.values(p).every((v) => v === null || v.length === 0);

/** The stored item: without the zip paths, and pointing at this phone's copy of the photo. */
export function toItem({ photo: _p, thumb: _t, ...item }: BackupItem, photoId?: number): Item {
  return photoId == null ? item : { ...item, photoId };
}

export interface ImportResult {
  added: number;
  updated: number;
  /** Items that came in without their picture, because it was missing from the file or damaged. */
  photosMissing: number;
}

/**
 * Writes a plan. Each item goes in together with its photo, so stopping halfway (the app is closed, the phone
 * is full) leaves a working closet, and importing the same file again adds the rest.
 */
export async function applyBackup(backup: Backup, plan: MergePlan, onProgress: OnProgress): Promise<ImportResult> {
  const result: ImportResult = { added: 0, updated: 0, photosMissing: 0 };
  const rows = [...plan.addItems, ...plan.updateItems];

  // Fresh in-memory blobs: ones that point into the picked file may stop working once it's gone.
  const picture = async (path?: string) => {
    if (!path) return undefined;
    try {
      return new Blob([await backup.zip.read(backup.folder + path, MAX_FILE)], { type: 'image/jpeg' });
    } catch (err) {
      console.error('could not read photo', err);
      return undefined;
    }
  };

  try {
    for (const [n, row] of rows.entries()) {
      onProgress(n + 1, rows.length);
      // A photo never changes after it's saved, so an item that has one here keeps it.
      const hasPhoto = (await db.items.get(row.id))?.photoId != null;
      // Read before the transaction: waiting on anything but the database inside one would end it.
      const image = hasPhoto || row.source !== 'photo' ? undefined : await picture(row.photo);
      const thumb = image && (await picture(row.thumb));
      const outcome = await db.transaction('rw', db.items, db.photos, async () => {
        const mine = await db.items.get(row.id);
        if (!isNewer(row, mine)) return 'kept';
        let photoId = mine?.photoId;
        if (photoId == null && image) photoId = await db.photos.add(compact({ image, thumb, createdAt: row.createdAt }) as Photo);
        await db.items.put(toItem(row, photoId));
        return mine ? 'updated' : 'added';
      });
      if (outcome === 'kept') continue;
      result[outcome]++;
      if (row.source === 'photo' && !hasPhoto && !image) result.photosMissing++;
    }

    await db.transaction('rw', db.outfits, db.feedback, db.neverPair, async () => {
      for (const o of [...plan.addOutfits, ...plan.updateOutfits]) if (isNewer(o, await db.outfits.get(o.id))) await db.outfits.put(o);
      await db.feedback.bulkAdd(newVotes(await db.feedback.toArray(), plan.addFeedback) as Feedback[]);
      await db.neverPair.bulkPut(plan.addPairs);
    });
    if (plan.city && !getCity()) setCity(plan.city);
  } catch (err) {
    console.error('import stopped', err);
    const done = result.added + result.updated;
    const why = isFull(err) ? 'This phone is out of space' : 'Something went wrong';
    const next = isFull(err) ? 'Free up some space, then import the same file again' : 'Import the same file again';
    throw new BackupError(`${why}, so the import stopped after ${done} of ${rows.length} items. ${next} to add the rest.`);
  }
  return result;
}

function isFull(err: unknown): boolean {
  const e = err as { name?: string; inner?: { name?: string } } | null;
  return e?.name === 'QuotaExceededError' || e?.inner?.name === 'QuotaExceededError';
}
