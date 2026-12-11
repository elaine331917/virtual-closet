import type { TagResult } from './ai';

export interface TagQueueOptions {
  /** Asks AI for tags. Expected never to throw (tagPhoto doesn't), but a throw counts as "unavailable". */
  tag: (small: Blob) => Promise<TagResult>;
  /** Called once per photo with its final result. The photo counts as in the queue until this finishes. */
  onDone: (id: string, result: TagResult) => void | Promise<void>;
  /** Photos tagged at the same time. */
  concurrency?: number;
  /** How long to pause everything after AI says it's busy (rate limited). */
  busyWaitMs?: number;
  /** Injected for tests. */
  wait?: (ms: number) => Promise<void>;
}

interface Job {
  id: string;
  small: Blob;
  retried: boolean;
}

/**
 * Tags a batch of photos in the background, a few at a time, in the order they were added.
 * When AI is busy, the whole queue pauses, and that photo is tried once more; after that it
 * gets the manual-tags result, so one rate limit never stalls the batch.
 */
export class TagQueue {
  private waiting: Job[] = [];
  private running = new Set<string>();
  private paused: Promise<void> | null = null;
  private idleWaiters: (() => void)[] = [];
  private readonly concurrency: number;
  private readonly busyWaitMs: number;
  private readonly wait: (ms: number) => Promise<void>;

  constructor(private readonly opts: TagQueueOptions) {
    this.concurrency = opts.concurrency ?? 2;
    this.busyWaitMs = opts.busyWaitMs ?? 20_000;
    this.wait = opts.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** True while the photo is waiting or being tagged. */
  has(id: string): boolean {
    return this.running.has(id) || this.waiting.some((j) => j.id === id);
  }

  /** Queues a photo. `front` puts it next in line (e.g. "Try AI again" on the photo you're looking at). */
  add(id: string, small: Blob, { front = false } = {}): void {
    if (this.has(id)) return;
    const job = { id, small, retried: false };
    if (front) this.waiting.unshift(job);
    else this.waiting.push(job);
    this.pump();
  }

  /** Drops a waiting photo (skipped or discarded). One already being tagged still finishes. */
  remove(id: string): void {
    this.waiting = this.waiting.filter((j) => j.id !== id);
    this.settle();
  }

  clear(): void {
    this.waiting = [];
    this.settle();
  }

  /** Resolves once nothing is waiting or running. */
  idle(): Promise<void> {
    if (!this.waiting.length && !this.running.size) return Promise.resolve();
    return new Promise((r) => this.idleWaiters.push(r));
  }

  private pump(): void {
    while (!this.paused && this.running.size < this.concurrency && this.waiting.length) {
      const job = this.waiting.shift()!;
      this.running.add(job.id);
      void this.run(job);
    }
    this.settle();
  }

  private async run(job: Job): Promise<void> {
    let result: TagResult;
    try {
      result = await this.opts.tag(job.small);
    } catch {
      result = { ok: false, reason: 'unavailable', message: 'AI tagging didn’t answer, so fill in the tags yourself.' };
    }
    if (!result.ok && result.reason === 'busy' && !job.retried) {
      this.running.delete(job.id);
      this.waiting.unshift({ ...job, retried: true });
      this.paused ??= this.wait(this.busyWaitMs).then(() => {
        this.paused = null;
        this.pump();
      });
      return;
    }
    try {
      await this.opts.onDone(job.id, result);
    } finally {
      this.running.delete(job.id);
      this.pump();
    }
  }

  private settle(): void {
    if (this.waiting.length || this.running.size) return;
    const waiters = this.idleWaiters;
    this.idleWaiters = [];
    waiters.forEach((r) => r());
  }
}
