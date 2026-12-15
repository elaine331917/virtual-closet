import { useRef, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import ItemArt from '../ItemArt';
import { clampIndex, frontIndex, poseFor, swipeSteps, type Row } from '../closetRows';
import type { Item } from '../db';
import { href, itemHref } from '../router';

interface Props {
  row: Row;
  /** The card in front, remembered by item id so it stays put when items are added or filtered. */
  frontId: string | undefined;
  onFront: (id: string) => void;
  /** The item whose name and Edit button are showing, if any. */
  openId: string | null;
  onOpen: (id: string | null) => void;
}

const describe = (item: Item) => (item.colorName ? `${item.name}, ${item.colorName}` : item.name);

/**
 * One closet row: overlapping cards you flip through by tapping a side card, swiping, scrolling sideways
 * or with the arrow keys. The front card shows its name and an Edit button on hover, or when tapped.
 */
export default function ClosetRow({ row, frontId, onFront, openId, onOpen }: Props) {
  const rail = useRef<HTMLDivElement>(null);
  const downX = useRef<number | null>(null);
  const swiped = useRef(false);
  const wheel = useRef(0);
  const count = row.items.length;
  const front = frontIndex(row.items, frontId);
  const headingId = `rail-${row.id}`;

  const go = (index: number, focus = false) => {
    const next = clampIndex(index, count);
    if (next !== front) {
      onFront(row.items[next].id);
      onOpen(null);
    }
    if (focus) {
      requestAnimationFrame(() => rail.current?.querySelector<HTMLButtonElement>(`[data-index="${next}"]`)?.focus());
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.isPrimary) downX.current = e.clientX;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (downX.current == null) return;
    const steps = swipeSteps(e.clientX - downX.current);
    downX.current = null;
    if (!steps) return;
    // The click that follows a swipe must not also pick a card.
    swiped.current = true;
    setTimeout(() => (swiped.current = false));
    go(front + steps);
  };
  const onWheel = (e: WheelEvent) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    wheel.current += e.deltaX;
    if (Math.abs(wheel.current) > 40) {
      go(front + Math.sign(wheel.current));
      wheel.current = 0;
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const to = { ArrowLeft: front - 1, ArrowRight: front + 1, Home: 0, End: count - 1 }[e.key];
    if (to != null) {
      e.preventDefault();
      go(to, true);
    } else if (e.key === 'Escape') {
      onOpen(null);
    }
  };

  return (
    <section className="rail-row" aria-labelledby={headingId}>
      <div className="rail-head">
        <h2 id={headingId}>{row.label}</h2>
        {count > 0 && (
          <span className="muted">
            {front + 1} of {count}
          </span>
        )}
      </div>

      {count === 0 ? (
        <div className="rail-empty">
          <span>{row.empty}</span>
          <a href={href('add')}>Add one</a>
        </div>
      ) : (
        <div
          ref={rail}
          className="rail"
          data-hanging={row.hanging}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (downX.current = null)}
          onWheel={onWheel}
          onKeyDown={onKeyDown}
        >
          {row.items.map((item, i) => {
            const isFront = i === front;
            const open = isFront && openId === item.id;
            const pose = poseFor(i - front);
            return (
              <div
                key={item.id}
                className="rail-slot"
                style={{
                  transform: `translateX(${pose.x}px) translateZ(${pose.depth}px) rotateY(${pose.rotate}deg)`,
                  zIndex: pose.zIndex,
                }}
              >
                {row.hanging && (
                  <svg className="hanger" viewBox="0 0 112 16" aria-hidden="true">
                    <path d="M56 11V7q0-6 5-6t4.5 4.5M16 16l40-5 40 5" />
                  </svg>
                )}
                <div className="rail-card" data-front={isFront}>
                  <button
                    type="button"
                    data-index={i}
                    tabIndex={isFront ? 0 : -1}
                    aria-label={isFront ? `${describe(item)}, ${i + 1} of ${count}` : `Show ${describe(item)}`}
                    aria-expanded={isFront ? open : undefined}
                    onClick={() => {
                      if (swiped.current) return;
                      if (isFront) onOpen(open ? null : item.id);
                      else go(i);
                    }}
                  >
                    <ItemArt item={item} />
                  </button>
                  {isFront && (
                    <div className="rail-overlay" data-open={open}>
                      <span className="rail-name">{item.name}</span>
                      <a className="rail-edit" href={itemHref(item.id)}>
                        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4" />
                        </svg>
                        Edit<span className="sr-only"> {describe(item)}</span>
                      </a>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
