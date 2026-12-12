import { useMemo, useSyncExternalStore } from 'react';

/**
 * Routes live in the URL hash (#/closet, #/item/<id>), so the static Worker and offline cache need no server routes.
 */
export const tabs = ['closet', 'add', 'outfits', 'settings'] as const;
export type Tab = (typeof tabs)[number];
export type Route = { name: Tab } | { name: 'item'; id: string };

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#\/?/, '');
  const item = path.match(/^item\/([\w-]+)$/);
  if (item) return { name: 'item', id: item[1] };
  return { name: (tabs as readonly string[]).includes(path) ? (path as Tab) : 'closet' };
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return useMemo(() => parseHash(hash), [hash]);
}

export const href = (tab: Tab) => `#/${tab}`;
export const itemHref = (id: string) => `#/item/${id}`;

export function navigate(tab: Tab) {
  location.hash = href(tab);
}
