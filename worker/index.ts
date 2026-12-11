/**
 * Serves the app's static files and one API route: POST /api/tag.
 * The Gemini key and passcode are Worker secrets and never reach the browser.
 */
import { COLOR_NAMES, CATEGORIES, OCCASIONS, WARMTH, validateTags } from '../src/tags';

interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
  GEMINI_API_KEY?: string;
  PASSCODE?: string;
  GEMINI_MODEL?: string;
  /** Only for local testing against a mock server. */
  GEMINI_BASE_URL?: string;
}

const MAX_BYTES = 1_500_000; // the app sends a ~768 px JPEG, well under this

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (pathname === '/api/tag') return tag(req, env);
    if (pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    return env.ASSETS.fetch(req);
  },
};

async function tag(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  if (!env.GEMINI_API_KEY || !env.PASSCODE) return json({ error: 'AI tagging is not set up yet' }, 503);
  if (!(await sameText(req.headers.get('x-passcode') ?? '', env.PASSCODE))) {
    return json({ error: 'Wrong passcode' }, 401);
  }
  if (req.headers.get('content-type') !== 'image/jpeg') return json({ error: 'Send a JPEG' }, 415);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) return json({ error: 'Photo is too large' }, 413);

  const image = await req.arrayBuffer();
  if (image.byteLength === 0 || image.byteLength > MAX_BYTES) return json({ error: 'Photo is too large' }, 413);

  try {
    const raw = await askGemini(image, env);
    return json({ tags: validateTags(raw) });
  } catch (err) {
    console.error('tagging failed', err instanceof Error ? err.message : err);
    return json({ error: 'AI tagging failed' }, 502);
  }
}

const PROMPT = `You tag one photo of a clothing item for a personal closet app. Look at the main item only.
- category: exactly one of these:
  - tops: t-shirts, shirts, blouses, tank tops, polos, sweaters, hoodies, sweatshirts
  - bottoms: jeans, trousers, pants, shorts, skirts, leggings, joggers
  - dresses: dresses, jumpsuits, rompers, overalls (one piece that covers top and bottom)
  - shoes: sneakers, boots, sandals, heels, flats, loafers, slippers
  - jackets: jackets, coats, blazers, cardigans, vests, raincoats, puffers (worn over a top)
  - accessories: bags, glasses, sunglasses, jewelry, hats, scarves, belts, watches, gloves
- name: 1 to 3 words for the item type, like "Hoodie", "Midi skirt" or "Ankle boots". Never include a color or brand.
- color: the closest of the listed colors to the item's main color.
- hex: the item's main color as #rrggbb.
- warmth: light (summer), medium (spring/fall) or heavy (winter).
- occasions: 1 to 3 that fit.
- rainSafe: true only for things made for rain, like a raincoat, rain boots or a waterproof shell.`;

async function askGemini(image: ArrayBuffer, env: Env): Promise<unknown> {
  const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const base = env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
  const res = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ inline_data: { mime_type: 'image/jpeg', data: base64(image) } }, { text: PROMPT }],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 300,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            category: { type: 'STRING', enum: CATEGORIES },
            name: { type: 'STRING' },
            color: { type: 'STRING', enum: COLOR_NAMES },
            hex: { type: 'STRING' },
            warmth: { type: 'STRING', enum: WARMTH },
            occasions: { type: 'ARRAY', items: { type: 'STRING', enum: OCCASIONS } },
            rainSafe: { type: 'BOOLEAN' },
          },
          required: ['category', 'name', 'color', 'hex', 'warmth', 'occasions', 'rainSafe'],
        },
      },
    }),
  });
  if (!res.ok) {
    // Google's error message says what was wrong with the request (model name, schema, quota). It never contains the key.
    const detail = await res.text().catch(() => '');
    throw new Error(`Gemini returned ${res.status}: ${detail.slice(0, 500)}`);
  }
  const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = body.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
  if (!text) throw new Error(`Gemini returned no text: ${JSON.stringify(body).slice(0, 500)}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Gemini returned text that isn't JSON: ${text.slice(0, 200)}`);
  }
}

function base64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Compares hashes so the check takes the same time whatever the guess. */
async function sameText(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}
