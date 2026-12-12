/**
 * Serves the app's static files and two API routes: POST /api/tag and POST /api/outfits.
 * The Gemini key and passcode are Worker secrets and never reach the browser.
 */
import { COLOR_NAMES, CATEGORIES, OCCASIONS, WARMTH, validateTags } from '../src/tags';
import { itemLabel, MAX_BODY_BYTES, MAX_PICKS, validatePayload, validatePicks, whyFits, type PickPayload } from '../src/outfits/aiPicks';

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
    if (pathname === '/api/outfits') return outfits(req, env);
    if (pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    return env.ASSETS.fetch(req);
  },
};

/** The checks every AI route starts with. Returns an error response, or null to go on. */
async function guard(req: Request, env: Env): Promise<Response | null> {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  if (!env.GEMINI_API_KEY || !env.PASSCODE) return json({ error: 'AI is not set up yet' }, 503);
  if (!(await sameText(req.headers.get('x-passcode') ?? '', env.PASSCODE))) {
    return json({ error: 'Wrong passcode' }, 401);
  }
  return null;
}

async function tag(req: Request, env: Env): Promise<Response> {
  const denied = await guard(req, env);
  if (denied) return denied;
  if (req.headers.get('content-type') !== 'image/jpeg') return json({ error: 'Send a JPEG' }, 415);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) return json({ error: 'Photo is too large' }, 413);

  const image = await req.arrayBuffer();
  if (image.byteLength === 0 || image.byteLength > MAX_BYTES) return json({ error: 'Photo is too large' }, 413);

  try {
    const raw = await askGemini(env, {
      parts: [{ inline_data: { mime_type: 'image/jpeg', data: base64(image) } }, { text: PROMPT }],
      timeoutMs: 20_000,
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
    });
    return json({ tags: validateTags(raw) });
  } catch (err) {
    if (err instanceof GeminiError && err.status === 429) {
      console.error('tagging: Gemini rate limit', err.message);
      return json({ error: 'busy' }, 503);
    }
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
  - hosiery: socks, tights, stockings, pantyhose, leg warmers (worn with an outfit, never as the bottoms)
  - accessories: bags, glasses, sunglasses, jewelry, hats, scarves, belts, watches, gloves
- name: 1 to 3 words for the item type, like "Hoodie", "Midi skirt" or "Ankle boots". Never include a color or brand.
- color: the closest of the listed colors to the item's main color.
- hex: the item's main color as #rrggbb.
- warmth: light (summer), medium (spring/fall) or heavy (winter).
- occasions: 1 to 3 that fit.
- rainSafe: true only for things made for rain, like a raincoat, rain boots or a waterproof shell.`;

/**
 * Reorders the rules' shortlist for style and taste. Gemini can only answer with candidate ids,
 * and the reply is checked again, so it can never add an outfit the rules didn't allow.
 */
async function outfits(req: Request, env: Env): Promise<Response> {
  const denied = await guard(req, env);
  if (denied) return denied;
  const type = (req.headers.get('content-type') ?? '').split(';')[0].trim();
  if (type !== 'application/json') return json({ error: 'Send JSON' }, 415);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return json({ error: 'Request is too large' }, 413);

  const body = await req.arrayBuffer();
  if (body.byteLength > MAX_BODY_BYTES) return json({ error: 'Request is too large' }, 413);
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return json({ error: 'Body is not JSON' }, 400);
  }
  const checked = validatePayload(raw);
  if (!checked.ok) return json({ error: checked.error }, 400);
  const payload = checked.value;
  const ids = payload.candidates.map((c) => c.id);

  try {
    const reply = await askGemini(env, {
      parts: [{ text: picksPrompt(payload) }],
      timeoutMs: 8_000, // the deck is waiting on this
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 600,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            picks: {
              type: 'ARRAY',
              maxItems: MAX_PICKS,
              items: {
                type: 'OBJECT',
                properties: { id: { type: 'STRING', enum: ids }, why: { type: 'STRING' } },
                required: ['id', 'why'],
              },
            },
          },
          required: ['picks'],
        },
      },
    });
    const picks = validatePicks(reply, ids);
    if (!picks.length) throw new Error(`Gemini picked no valid outfit: ${JSON.stringify(reply).slice(0, 300)}`);
    // A sentence about another outfit is dropped. The pick itself is still a valid outfit, so it stays.
    const outfitOf = new Map(payload.candidates.map((c) => [c.id, c.items]));
    const fitted = picks.map((p) => {
      if (whyFits(p.why, outfitOf.get(p.id)!, payload.items)) return p;
      console.warn(`outfit picks: dropped a why that names other pieces, ${p.id}: ${p.why}`);
      return { ...p, why: '' };
    });
    return json({ picks: fitted });
  } catch (err) {
    if (err instanceof GeminiError && err.status === 429) {
      console.error('outfit picks: Gemini rate limit', err.message);
      return json({ error: 'busy' }, 503);
    }
    console.error('outfit picks failed', err instanceof Error ? err.message : err);
    return json({ error: 'AI outfit picks failed' }, 502);
  }
}

/**
 * The request as compact text, with short aliases instead of UUIDs. Outfits spell out their pieces next to the
 * aliases: with aliases alone, Gemini can mix up which outfit it is describing.
 */
function picksPrompt(p: PickPayload): string {
  const r = p.request;
  const items = p.items.map(
    (i) => `${i.id} | ${i.name} | ${i.category} | ${i.color} | ${i.warmth} | ${i.occasions.join(',') || '-'} | ${i.rainSafe ? 'rain-safe' : '-'}`,
  );
  const labels = new Map(p.items.map((i) => [i.id, `${i.id} ${itemLabel(i)}`]));
  const outfit = (ids: string[]) => ids.map((id) => labels.get(id)).join(' + ');
  const cands = p.candidates.map((c) => `${c.id}: ${outfit(c.items)}`);
  const groups = (list: string[][]) => (list.length ? list.map(outfit).join('; ') : 'none yet');
  return `You help one person pick outfits from their own closet.
Request: occasion ${r.occasion}, weather ${r.weather}, color preference ${r.colorPref ?? 'none'}.

Items (id | name | category | color | warmth | occasions | rain):
${items.join('\n')}

Candidates are valid outfits, listed best-first by rules (weather, occasion, color):
${cands.join('\n')}

The person's taste, latest first:
Liked together: ${groups(p.taste.liked)}
Disliked together: ${groups(p.taste.disliked)}

Reorder the candidates for style and this person's taste. Pick up to ${MAX_PICKS}, best first, using only the candidate ids above.
- Favor pieces and pairings they liked; avoid ones they disliked.
- Don't repeat the rules' notes about weather, rain or the color preference.
- why: one friendly sentence, 120 characters or fewer, naming only pieces on that candidate's own line. Never use the item ids in it.`;
}

class GeminiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

interface GeminiCall {
  parts: unknown[];
  generationConfig: Record<string, unknown>;
  timeoutMs: number;
}

async function askGemini(env: Env, call: GeminiCall): Promise<unknown> {
  const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const base = env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
  const res = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
    signal: AbortSignal.timeout(call.timeoutMs),
    body: JSON.stringify({ contents: [{ role: 'user', parts: call.parts }], generationConfig: call.generationConfig }),
  });
  if (!res.ok) {
    // Google's error message says what was wrong with the request (model name, schema, quota). It never contains the key.
    const detail = await res.text().catch(() => '');
    throw new GeminiError(res.status, `Gemini returned ${res.status}: ${detail.slice(0, 500)}`);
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
