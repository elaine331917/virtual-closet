import { useSyncExternalStore } from 'react';

/** The three tabs. Routes live in the URL hash (#/closet), so the static Worker and offline cache need no server routes. */
export const routes = ['closet', 'add', 'outfits'] as const;
export type Route = (typeof routes)[number];

function current(): Route {
  const name = location.hash.replace(/^#\/?/, '');
  return (routes as readonly string[]).includes(name) ? (name as Route) : 'closet';
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, current);
}

export function href(route: Route) {
  return `#/${route}`;
}

export function navigate(route: Route) {
  location.hash = href(route);
}
