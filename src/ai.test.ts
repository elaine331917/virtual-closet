import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { aiEnabled, pickOutfits, setAiEnabled, setPasscode, tagPhoto } from './ai';

const fetchMock = vi.fn(async () => new Response(JSON.stringify({ tags: { name: 'Shirt' } })));

beforeEach(() => {
  const saved = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
    removeItem: (k: string) => void saved.delete(k),
  });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockClear();
  setPasscode('test');
});
afterEach(() => vi.unstubAllGlobals());

it('is on until it is turned off', () => {
  expect(aiEnabled()).toBe(true);
  setAiEnabled(false);
  expect(aiEnabled()).toBe(false);
  setAiEnabled(true);
  expect(aiEnabled()).toBe(true);
});

it('sends nothing to AI while it is off', async () => {
  setAiEnabled(false);
  expect(await tagPhoto(new Blob(['x']))).toMatchObject({ ok: false, reason: 'off' });
  expect(await pickOutfits({} as never)).toMatchObject({ ok: false, reason: 'off' });
  expect(fetchMock).not.toHaveBeenCalled();
  setAiEnabled(true);
  expect(await tagPhoto(new Blob(['x']))).toMatchObject({ ok: true });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
