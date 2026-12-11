import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';

export interface DeckHandle {
  /** Throw the top card off screen (for the Shuffle and thumbs-down buttons). */
  throwCard(dir: 1 | -1): void;
}

type Phase = 'idle' | 'dragging' | 'returning' | 'leaving';

const THROW_DISTANCE = 90; // px of drag that counts as a swipe
const THROW_SPEED = 0.5; // px per ms: a quick flick also counts
const LEAVE_MS = 280;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A stack of face-down cards with the current suggestion on top.
 * Swipe the top card either way to throw it to the back; the next one flips face up, like opening a card pack.
 * Change `cardKey` to deal a new card.
 */
export default function Deck({
  cardKey,
  onThrown,
  backs = 2,
  locked = false,
  children,
  ref,
}: {
  cardKey: string | number;
  /** How many cards to show waiting under the top one (0–2). */
  backs?: number;
  /** No swiping: there is no other card to show. Buttons can still throw the card. */
  locked?: boolean;
  onThrown: (dir: 1 | -1) => void;
  children: ReactNode;
  ref?: Ref<DeckHandle>;
}) {
  const [dx, setDx] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const start = useRef<{ x: number; y: number; t: number; locked: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  // A new card arrives: reset the throw during render, so it never slides back in from the side.
  const [dealt, setDealt] = useState(cardKey);
  if (dealt !== cardKey) {
    setDealt(cardKey);
    setDx(0);
    setPhase('idle');
  }
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function leave(dir: 1 | -1) {
    if (phase === 'leaving') return;
    if (reducedMotion()) return onThrown(dir);
    setPhase('leaving');
    setDx(dir * Math.max(window.innerWidth, 400) * 1.1);
    timer.current = window.setTimeout(() => {
      onThrown(dir);
      // If no new card was dealt, bring this one back rather than leave an empty spot.
      setPhase('returning');
      setDx(0);
    }, LEAVE_MS);
  }

  useImperativeHandle(ref, () => ({ throwCard: leave }));

  function onPointerDown(e: React.PointerEvent) {
    if (locked || phase === 'leaving' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    start.current = { x: e.clientX, y: e.clientY, t: performance.now(), locked: false };
  }

  function onPointerMove(e: React.PointerEvent) {
    const s = start.current;
    if (!s) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (!s.locked) {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) {
        start.current = null; // a vertical scroll, not a swipe
        return;
      }
      if (Math.abs(mx) < 6) return;
      s.locked = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setPhase('dragging');
    }
    setDx(mx);
  }

  function onPointerUp(e: React.PointerEvent) {
    const s = start.current;
    start.current = null;
    if (!s?.locked) return;
    const mx = e.clientX - s.x;
    const speed = Math.abs(mx) / Math.max(1, performance.now() - s.t);
    if (Math.abs(mx) > THROW_DISTANCE || (speed > THROW_SPEED && Math.abs(mx) > 30)) leave(mx > 0 ? 1 : -1);
    else {
      setPhase('returning');
      setDx(0);
    }
  }

  const style: React.CSSProperties = {
    transform: `translateX(${dx}px) rotate(${dx * 0.05}deg)`,
    transition: phase === 'dragging' ? 'none' : `transform ${LEAVE_MS}ms cubic-bezier(.2,.7,.3,1), opacity ${LEAVE_MS}ms`,
    opacity: phase === 'leaving' ? 0 : 1,
  };

  return (
    <div className="deck">
      {backs >= 2 && <div className="card-back back-2" aria-hidden="true" />}
      {backs >= 1 && <div className="card-back back-1" aria-hidden="true" />}
      <div
        key={cardKey}
        className={locked ? 'card-top locked' : 'card-top'}
        style={style}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onTransitionEnd={() => phase === 'returning' && setPhase('idle')}
      >
        <div className="card-face">
          {children}
        </div>
      </div>
    </div>
  );
}
