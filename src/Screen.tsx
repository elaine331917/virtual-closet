import { useEffect, useRef, type ReactNode } from 'react';

export type Dir = 'initial' | 'forward' | 'back' | 'none';

/**
 * Which way a screen change goes: deeper (forward), shallower (back) or sideways (none).
 * `rank` orders screens: tabs left to right, detail screens after their parent.
 */
export function useTransitionDir(key: string, rank: number): Dir {
  const prev = useRef<{ key: string; rank: number } | null>(null);
  const dir = useRef<Dir>('initial');
  if (prev.current && prev.current.key !== key) {
    dir.current = rank > prev.current.rank ? 'forward' : rank < prev.current.rank ? 'back' : 'none';
  }
  useEffect(() => {
    prev.current = { key, rank };
  }, [key, rank]);
  return dir.current;
}

/** Wraps a screen so it slides and fades in when it mounts. Give it a `key` per screen. The first screen shown doesn't animate. */
export default function Screen({ dir, children }: { dir: Dir; children: ReactNode }) {
  return (
    <div className="screen" data-dir={dir}>
      {children}
    </div>
  );
}
