import type { Tags, TagResult } from './tags';
import type { Pick, PickPayload } from './outfits/aiPicks';

const PASSCODE_KEY = 'vc-passcode';

export const getPasscode = () => localStorage.getItem(PASSCODE_KEY) ?? '';
export const setPasscode = (p: string) => localStorage.setItem(PASSCODE_KEY, p);

const AI_KEY = 'vc-ai';

/** The Enable AI switch in Settings: photo tags and outfit picks. On unless it was turned off. */
export const aiEnabled = () => localStorage.getItem(AI_KEY) !== 'off';
export const setAiEnabled = (on: boolean) => (on ? localStorage.removeItem(AI_KEY) : localStorage.setItem(AI_KEY, 'off'));

export type { TagResult };

/** Asks the Worker to tag a small JPEG. Never throws: on any failure the app falls back to manual tags. */
export async function tagPhoto(small: Blob): Promise<TagResult> {
  if (!aiEnabled()) return { ok: false, reason: 'off', message: 'Fill in the tags, then save.' };
  if (!navigator.onLine) return { ok: false, reason: 'offline', message: 'You’re offline, so fill in the tags yourself.' };
  const passcode = getPasscode();
  if (!passcode) return { ok: false, reason: 'passcode', message: 'Enter the passcode to turn on AI tagging.' };
  try {
    const res = await fetch('/api/tag', {
      method: 'POST',
      headers: { 'content-type': 'image/jpeg', 'x-passcode': passcode },
      body: small,
      signal: AbortSignal.timeout(25_000),
    });
    if (res.status === 401) return { ok: false, reason: 'passcode', message: 'That passcode didn’t work. Try again.' };
    if (res.status === 503 && ((await res.clone().json().catch(() => ({}))) as { error?: string }).error === 'busy')
      return { ok: false, reason: 'busy', message: 'AI has hit its limit for now, so fill in the tags yourself.' };
    if (!res.ok) return { ok: false, reason: 'unavailable', message: 'AI tagging isn’t working right now, so fill in the tags yourself.' };
    const { tags } = (await res.json()) as { tags: Tags };
    return { ok: true, tags };
  } catch {
    return { ok: false, reason: 'unavailable', message: 'AI tagging didn’t answer, so fill in the tags yourself.' };
  }
}

export type PickReason = 'offline' | 'passcode' | 'off' | 'unavailable' | 'busy';
export type PickResult = { ok: true; picks: Pick[] } | { ok: false; reason: PickReason; message: string };

/**
 * Gemini outfit picks (an experiment on top of the rules): asks the Worker to reorder the rules' shortlist. Never throws: on any failure the deck uses the rules' order.
 */
export async function pickOutfits(payload: PickPayload): Promise<PickResult> {
  if (!aiEnabled()) return { ok: false, reason: 'off', message: '' };
  if (!navigator.onLine) return { ok: false, reason: 'offline', message: 'Using rule picks: you’re offline.' };
  const passcode = getPasscode();
  if (!passcode)
    return { ok: false, reason: 'passcode', message: 'Rule picks. AI picks turn on once you enter the passcode when adding a photo.' };
  try {
    const res = await fetch('/api/outfits', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-passcode': passcode },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(9_000),
    });
    if (res.status === 401)
      return { ok: false, reason: 'passcode', message: 'Using rule picks: the AI passcode didn’t work. Enter it again when adding a photo.' };
    const body = (await res.json().catch(() => ({}))) as { picks?: Pick[]; error?: string };
    if (res.status === 503 && body.error === 'busy')
      return { ok: false, reason: 'busy', message: 'Using rule picks: AI has hit its limit for now.' };
    if (!res.ok || !body.picks?.length)
      return { ok: false, reason: 'unavailable', message: 'Using rule picks: AI picks aren’t working right now.' };
    return { ok: true, picks: body.picks };
  } catch {
    return { ok: false, reason: 'unavailable', message: 'Using rule picks: AI picks didn’t answer.' };
  }
}
