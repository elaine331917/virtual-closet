import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './index';

const env = {
  ASSETS: { fetch: async () => new Response('asset') },
  GEMINI_API_KEY: 'test-key',
  PASSCODE: 'open-sesame',
};

const payload = {
  request: { occasion: 'casual', weather: 'mild' },
  items: [
    { id: 'i1', name: 'Tee', category: 'tops', color: 'White', warmth: 'light', occasions: ['casual'], rainSafe: false },
    { id: 'i2', name: 'Jeans', category: 'bottoms', color: 'Blue', warmth: 'medium', occasions: ['casual'], rainSafe: false },
    { id: 'i3', name: 'Sneakers', category: 'shoes', color: 'White', warmth: 'medium', occasions: ['casual'], rainSafe: false },
    { id: 'i4', name: 'Dress', category: 'dresses', color: 'Red', warmth: 'light', occasions: ['casual'], rainSafe: false },
  ],
  candidates: [
    { id: 'c1', items: ['i1', 'i2', 'i3'] },
    { id: 'c2', items: ['i4', 'i3'] },
    { id: 'c3', items: ['i1', 'i2'] },
  ],
  taste: { liked: [['i4', 'i3']], disliked: [] },
};

function post(body: unknown, headers: Record<string, string> = {}) {
  return worker.fetch(
    new Request('https://closet.test/api/outfits', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-passcode': 'open-sesame', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    env,
  );
}

/** Stubs Gemini with a reply: a JSON object for its text, or a whole Response. */
function gemini(reply: unknown) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
    reply instanceof Response
      ? reply
      : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }), {
          headers: { 'content-type': 'application/json' },
        }),
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('POST /api/outfits', () => {
  it('returns checked picks and sends Gemini only candidate ids to choose from', async () => {
    const fetch = gemini({ picks: [{ id: 'c2', why: 'The red dress with white sneakers.' }, { id: 'c1', why: 'Classic.' }] });
    const res = await post(payload);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      picks: [
        { id: 'c2', why: 'The red dress with white sneakers.' },
        { id: 'c1', why: 'Classic.' },
      ],
    });
    const sent = JSON.parse(fetch.mock.calls[0][1].body as string);
    expect(sent.generationConfig.responseSchema.properties.picks.items.properties.id.enum).toEqual(['c1', 'c2', 'c3']);
    expect(sent.generationConfig.temperature).toBe(0.4);
    const prompt: string = sent.contents[0].parts[0].text;
    expect(prompt).toContain('c2: i4 Red Dress + i3 White Sneakers');
    expect(prompt).toContain('i4 | Dress | dresses | Red | light | casual | -');
    expect(prompt).toContain('Liked together: i4 Red Dress + i3 White Sneakers');
    expect((fetch.mock.calls[0][1].headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
  });

  it('filters out made-up ids', async () => {
    gemini({ picks: [{ id: 'c9', why: 'Invented' }, { id: 'c3', why: 'Real' }] });
    expect(await (await post(payload)).json()).toEqual({ picks: [{ id: 'c3', why: 'Real' }] });
  });

  it('keeps a pick but drops its why when the sentence is about another outfit', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    gemini({
      picks: [
        { id: 'c1', why: 'The dress with sneakers keeps you cool.' },
        { id: 'c2', why: 'A white tee and jeans never fail.' },
        { id: 'c3', why: 'A white tee and blue jeans never fail.' },
      ],
    });
    expect(await (await post(payload)).json()).toEqual({
      picks: [
        { id: 'c1', why: '' },
        { id: 'c2', why: '' },
        { id: 'c3', why: 'A white tee and blue jeans never fail.' },
      ],
    });
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('is a 502 when no pick is valid', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    gemini({ picks: [{ id: 'c9', why: 'Invented' }] });
    expect((await post(payload)).status).toBe(502);
  });

  it('says busy when Gemini hits its rate limit', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    gemini(new Response('quota', { status: 429 }));
    const res = await post(payload);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'busy' });
  });

  it('is a 502 when Gemini times out', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      }),
    );
    expect((await post(payload)).status).toBe(502);
  });

  it('checks the passcode, method, type, size and shape before calling Gemini', async () => {
    const fetch = gemini({ picks: [] });
    expect((await post(payload, { 'x-passcode': 'wrong' })).status).toBe(401);
    expect((await post(payload, { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await post({ ...payload, pad: 'x'.repeat(30_000) })).status).toBe(413);
    expect((await post('{not json')).status).toBe(400);
    expect((await post({ ...payload, candidates: payload.candidates.slice(0, 2) })).status).toBe(400);
    expect((await post({ ...payload, request: { occasion: 'party', weather: 'mild' } })).status).toBe(400);
    const get = await worker.fetch(new Request('https://closet.test/api/outfits'), env);
    expect(get.status).toBe(405);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('is a 503 when the secrets are missing', async () => {
    const res = await worker.fetch(
      new Request('https://closet.test/api/outfits', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }),
      { ASSETS: env.ASSETS },
    );
    expect(res.status).toBe(503);
  });
});

describe('POST /api/tag', () => {
  const tagPost = () =>
    worker.fetch(
      new Request('https://closet.test/api/tag', {
        method: 'POST',
        headers: { 'content-type': 'image/jpeg', 'x-passcode': 'open-sesame' },
        body: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
      }),
      env,
    );

  it('turns a Gemini rate limit into 503 busy, so a batch upload can wait and retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    gemini(new Response('quota', { status: 429 }));
    const res = await tagPost();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'busy' });
  });

  it('keeps other Gemini failures as 502', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    gemini(new Response('boom', { status: 500 }));
    expect((await tagPost()).status).toBe(502);
  });
});
