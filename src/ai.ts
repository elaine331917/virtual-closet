import type { Tags } from './tags';

const PASSCODE_KEY = 'vc-passcode';

export const getPasscode = () => localStorage.getItem(PASSCODE_KEY) ?? '';
export const setPasscode = (p: string) => localStorage.setItem(PASSCODE_KEY, p);

export type TagResult =
  | { ok: true; tags: Tags }
  | { ok: false; reason: 'passcode' | 'offline' | 'unavailable'; message: string };

/** Asks the Worker to tag a small JPEG. Never throws: on any failure the app falls back to manual tags. */
export async function tagPhoto(small: Blob): Promise<TagResult> {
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
    if (!res.ok) return { ok: false, reason: 'unavailable', message: 'AI tagging isn’t working right now, so fill in the tags yourself.' };
    const { tags } = (await res.json()) as { tags: Tags };
    return { ok: true, tags };
  } catch {
    return { ok: false, reason: 'unavailable', message: 'AI tagging didn’t answer, so fill in the tags yourself.' };
  }
}
