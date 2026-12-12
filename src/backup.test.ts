import { describe, expect, it, vi } from 'vitest';
import {
  backupFileName, buildManifest, isEmptyPlan, parseManifest, planMerge, readBackup, toItem, type ClosetData,
} from './backup';
import type { Feedback, Item, Outfit } from './db';
import { parseHash } from './router';
import { writeZip } from './zip';

const item = (id: string, over: Partial<Item> = {}): Item => ({
  id, createdAt: 1, updatedAt: 10, source: 'template', shape: 'tee', category: 'tops', slot: 'top', color: '#4a6fa5',
  colorName: 'Blue', warmth: 'light', occasions: ['casual'], rainSafe: false, name: 'Shirt', editedFields: [], ...over,
});
const photoItem = (id: string, photoId: number) => {
  const { shape: _, ...rest } = item(id, { source: 'photo', photoId });
  return rest;
};
const outfit = (id: string, over: Partial<Outfit> = {}): Outfit => ({
  id, updatedAt: 10, savedAt: 10, itemIds: ['a', 'b'], occasion: 'work', weather: 'cold', ...over,
});
const vote = (id: number, over: Partial<Feedback> = {}): Feedback => ({
  id, itemIds: ['a', 'b'], vote: 1, occasion: 'work', weather: 'cold', date: 500, ...over,
});
const boston = { name: 'Boston', label: 'Boston, US', lat: 42.36, lon: -71.06, timezone: 'America/New_York' };
const empty: ClosetData = { items: [], outfits: [], feedback: [], neverPair: [], city: null };
const closet: ClosetData = {
  items: [item('a'), photoItem('b', 7)],
  outfits: [outfit('o1', { colorPref: 'Blue', pickedBy: 'ai', ruleRank: 4 })],
  feedback: [vote(3)],
  neverPair: [{ a: 'a', b: 'b' }],
  city: boston,
};
const files = new Map([['b', { photo: 'photos/b.jpg', thumb: 'thumbs/b.jpg' }]]);
/** Through JSON, as in a real file. */
const roundTrip = (data: ClosetData) => parseManifest(JSON.parse(JSON.stringify(buildManifest(data, files, 1000))));

describe('closet.json', () => {
  it('comes back the same, apart from photo and vote numbers', () => {
    const { manifest, skipped } = roundTrip(closet);
    expect(skipped).toBe(0);
    expect(toItem(manifest.items[0])).toEqual(closet.items[0]);
    expect(toItem(manifest.items[1], 7)).toEqual(closet.items[1]);
    expect(manifest.items[1]).toMatchObject({ photo: 'photos/b.jpg', thumb: 'thumbs/b.jpg' });
    expect(manifest.items[1]).not.toHaveProperty('photoId');
    expect(manifest.outfits).toEqual(closet.outfits);
    expect(manifest.feedback).toEqual([{ itemIds: ['a', 'b'], vote: 1, occasion: 'work', weather: 'cold', date: 500 }]);
    expect(manifest.neverPair).toEqual(closet.neverPair);
    expect(manifest.city).toEqual(boston);
  });

  it('holds only the closet, so never the AI passcode', () => {
    expect(Object.keys(buildManifest(closet, files)).sort()).toEqual(
      ['app', 'city', 'exportedAt', 'feedback', 'items', 'neverPair', 'outfits', 'version'],
    );
  });

  it('keeps untagged photos and retired shapes', () => {
    const untagged: Item = { id: 'u', createdAt: 1, updatedAt: 1, source: 'photo', photoId: 1, occasions: [], rainSafe: false, name: 'Untagged item', editedFields: [] };
    const { manifest } = roundTrip({ ...empty, items: [untagged, item('g', { shape: 'glasses' })] });
    expect(toItem(manifest.items[0], 1)).toEqual(untagged);
    expect(manifest.items[1].shape).toBe('glasses');
  });

  it('refuses other files and newer backups', () => {
    for (const bad of [null, [], 'x', {}, { app: 'other', version: 1, items: [] }, { app: 'virtual-closet', version: 1 }])
      expect(() => parseManifest(bad)).toThrow(/isn’t a Virtual Closet backup/);
    expect(() => parseManifest({ app: 'virtual-closet', version: 2, items: [] })).toThrow(/newer version/);
  });

  it('leaves out records that make no sense, and repairs fields', () => {
    const { manifest, skipped } = parseManifest({
      app: 'virtual-closet', version: 1,
      items: [
        item('ok', { slot: 'shoes', color: 'url(x)', warmth: 'boiling' as never, occasions: ['casual', 'party' as never] }),
        item('shape', { shape: 'constructor' as never }), item('../x'), item('time', { updatedAt: 'now' as never }), null,
        item('twice', { name: 'Old', updatedAt: 1 }), item('twice', { name: 'New', updatedAt: 2 }),
      ],
      outfits: [outfit('o', { itemIds: [] }), outfit('p', { weather: 'fog' as never })],
      feedback: [vote(1, { vote: 5 as never })],
      neverPair: [{ a: 'z', b: 'y' }, { a: 'x', b: 'x' }],
      city: { name: 'Nowhere', lat: 900, lon: 0 },
    });
    expect(manifest.items.map((i) => [i.id, i.name])).toEqual([['ok', 'Shirt'], ['twice', 'New']]);
    expect(manifest.items[0]).toMatchObject({ slot: 'top', occasions: ['casual'] });
    expect(manifest.items[0]).not.toHaveProperty('color');
    expect(manifest.items[0]).not.toHaveProperty('warmth');
    expect(manifest.neverPair).toEqual([{ a: 'y', b: 'z' }]);
    expect(manifest.city).toBeNull();
    expect(skipped).toBe(8);
  });
});

describe('planMerge', () => {
  const backup = roundTrip(closet).manifest;

  it('adds everything to an empty closet', () => {
    const plan = planMerge(empty, backup);
    expect(plan.addItems.map((i) => i.id)).toEqual(['a', 'b']);
    expect([plan.addOutfits, plan.addFeedback, plan.addPairs].map((x) => x.length)).toEqual([1, 1, 1]);
    expect(plan.city).toEqual(boston);
    expect(isEmptyPlan(plan)).toBe(false);
  });

  it('changes nothing when the backup is already here (ties keep the phone’s copy)', () => {
    const mine = { ...closet, items: [item('a', { name: 'Same time' }), closet.items[1]], feedback: [vote(99, { itemIds: ['b', 'a'] })] };
    expect(isEmptyPlan(planMerge(mine, backup))).toBe(true);
  });

  it('takes the newer copy, whichever side it is on', () => {
    const mine = {
      ...closet,
      items: [item('a', { updatedAt: 9 }), item('b', { updatedAt: 11 })],
      outfits: [outfit('o1', { updatedAt: 9 })],
    };
    const plan = planMerge(mine, backup);
    expect(plan.addItems).toEqual([]);
    expect(plan.updateItems.map((i) => i.id)).toEqual(['a']);
    expect(plan.updateOutfits.map((o) => o.id)).toEqual(['o1']);
  });

  it('never removes, adds only new votes and rules, and keeps your city', () => {
    const mine = { ...closet, items: [item('mine')], neverPair: [], city: { ...boston, name: 'Miami' } };
    const theirs = { ...backup, feedback: [...backup.feedback, { ...backup.feedback[0], date: 501 }, { ...backup.feedback[0], date: 501 }] };
    const plan = planMerge(mine, theirs);
    expect(plan.addItems.map((i) => i.id)).toEqual(['a', 'b']);
    expect(plan.addFeedback.map((v) => v.date)).toEqual([501]);
    expect(plan.addPairs).toEqual([{ a: 'a', b: 'b' }]);
    expect(plan.city).toBeNull();
  });
});

describe('readBackup', () => {
  const json = new Blob([JSON.stringify(buildManifest(closet, files))]);

  it('opens a backup, also when it was zipped again inside a folder', async () => {
    expect((await readBackup(await writeZip([{ name: 'closet.json', data: json }]))).folder).toBe('');
    const again = await readBackup(
      await writeZip([{ name: '__MACOSX/closet.json', data: new Blob(['x']) }, { name: 'my closet/closet.json', data: json }]),
    );
    expect(again.folder).toBe('my closet/');
    expect(again.manifest.items).toHaveLength(2);
  });

  it('explains files that are not backups', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const other = await writeZip([{ name: 'cat.txt', data: new Blob(['meow']) }]);
    const broken = await writeZip([{ name: 'closet.json', data: new Blob(['{']) }]);
    for (const f of [other, broken, new Blob(['hello'])]) await expect(readBackup(f)).rejects.toThrow(/isn’t a Virtual Closet backup/);
  });
});

it('names the file by local date', () => {
  expect(backupFileName(new Date(2026, 0, 5))).toBe('virtual-closet-2026-01-05.zip');
});

it('has a settings route', () => {
  expect(parseHash('#/settings')).toEqual({ name: 'settings' });
});
