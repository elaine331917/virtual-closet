import { describe, expect, it } from 'vitest';
import { TagQueue } from './batch';
import type { TagResult } from './ai';

const ok: TagResult = {
  ok: true,
  tags: { name: 'Tee', category: 'tops', colorName: 'White', hex: '#ffffff', warmth: 'light', occasions: ['casual'], rainSafe: false },
};
const busy: TagResult = { ok: false, reason: 'busy', message: 'busy' };
const blob = (id: string) => new Blob([id]);
const idOf = async (b: Blob) => await b.text();

/** A tag function you answer by hand, so tests control timing. */
function manualTagger() {
  const calls: { id: string; answer: (r: TagResult) => void }[] = [];
  const tag = (small: Blob) =>
    new Promise<TagResult>((resolve) => {
      void idOf(small).then((id) => calls.push({ id, answer: resolve }));
    });
  return { calls, tag };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('TagQueue', () => {
  it('tags at most 2 at a time, in the order added', async () => {
    const { calls, tag } = manualTagger();
    const done: string[] = [];
    const q = new TagQueue({ tag, onDone: (id) => void done.push(id) });
    ['a', 'b', 'c', 'd'].forEach((id) => q.add(id, blob(id)));
    await tick();
    expect(calls.map((c) => c.id)).toEqual(['a', 'b']);

    calls[0].answer(ok);
    await tick();
    expect(calls.map((c) => c.id)).toEqual(['a', 'b', 'c']);

    calls[1].answer(ok);
    calls[2].answer(ok);
    await tick();
    calls[3].answer(ok);
    await q.idle();
    expect(done).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keeps a photo "in the queue" until onDone finishes, so it is never queued twice', async () => {
    let finish!: () => void;
    const q = new TagQueue({ tag: async () => ok, onDone: () => new Promise<void>((r) => (finish = r)) });
    q.add('a', blob('a'));
    await tick();
    expect(q.has('a')).toBe(true);
    q.add('a', blob('a')); // ignored
    finish();
    await q.idle();
    expect(q.has('a')).toBe(false);
  });

  it('puts "front" photos next in line', async () => {
    const { calls, tag } = manualTagger();
    const q = new TagQueue({ tag, onDone: () => {}, concurrency: 1 });
    q.add('a', blob('a'));
    q.add('b', blob('b'));
    q.add('c', blob('c'), { front: true });
    await tick();
    calls[0].answer(ok);
    await tick();
    expect(calls.map((c) => c.id)).toEqual(['a', 'c']);
  });

  it('pauses on busy, retries that photo once, then gives up on it without stalling the rest', async () => {
    const results: Record<string, TagResult[]> = { a: [busy, busy], b: [ok] };
    const waits: number[] = [];
    const done: Record<string, TagResult> = {};
    const q = new TagQueue({
      tag: async (small) => results[await idOf(small)].shift()!,
      onDone: (id, r) => void (done[id] = r),
      concurrency: 1,
      busyWaitMs: 20_000,
      wait: async (ms) => void waits.push(ms),
    });
    q.add('a', blob('a'));
    q.add('b', blob('b'));
    await q.idle();
    expect(waits).toEqual([20_000]);
    expect(done.a).toEqual(busy); // tried twice, then the manual-tags fallback
    expect(done.b).toEqual(ok);
  });

  it('treats a throwing tagger as unavailable', async () => {
    let got: TagResult | undefined;
    const q = new TagQueue({ tag: async () => Promise.reject(new Error('x')), onDone: (_, r) => void (got = r) });
    q.add('a', blob('a'));
    await q.idle();
    expect(got).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('drops removed and cleared photos that have not started', async () => {
    const { calls, tag } = manualTagger();
    const done: string[] = [];
    const q = new TagQueue({ tag, onDone: (id) => void done.push(id), concurrency: 1 });
    ['a', 'b', 'c', 'd'].forEach((id) => q.add(id, blob(id)));
    q.remove('b');
    await tick();
    calls[0].answer(ok);
    await tick();
    q.clear();
    calls[1].answer(ok);
    await q.idle();
    expect(calls.map((c) => c.id)).toEqual(['a', 'c']);
    expect(done).toEqual(['a', 'c']);
  });
});
