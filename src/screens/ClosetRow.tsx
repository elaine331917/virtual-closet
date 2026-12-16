import { useRef, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import ItemArt from '../ItemArt';
import { clampIndex, frontIndex, HANGER_BAR, poseFor, swipeSteps, type Row } from '../closetRows';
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
 * One closet row. Clothes hang from a wooden rod as overlapping cards you flip through (tap a side card,
 * swipe, scroll sideways or use the arrow keys); shoes and accessories stand side by side on a shelf
 * that scrolls. A card shows its name and an Edit button on hover, or when tapped.
 */
export default function ClosetRow(props: Props) {
  const { row } = props;
  const count = row.items.length;
  const front = frontIndex(row.items, props.frontId);
  const headingId = `rail-${row.id}`;

  return (
    <section className="rail-row" aria-labelledby={headingId}>
      <div className="rail-head">
        <h2 id={headingId} className="plaque">
          {row.label}
        </h2>
        {count > 0 && (
          <span className="rail-count">
            {row.hanging ? `${front + 1} of ${count}` : count === 1 ? '1 item' : `${count} items`}
          </span>
        )}
      </div>

      {count === 0 ? (
        <div className="rail-empty">
          <span>{row.empty}</span>
          <a href={href('add')}>Add one</a>
        </div>
      ) : row.hanging ? (
        <HangingRail {...props} front={front} />
      ) : (
        <Shelf {...props} />
      )}
    </section>
  );
}

function HangingRail({ row, front, onFront, openId, onOpen }: Props & { front: number }) {
  const rail = useRef<HTMLDivElement>(null);
  const downX = useRef<number | null>(null);
  const swiped = useRef(false);
  const wheel = useRef(0);
  const count = row.items.length;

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
    <div
      ref={rail}
      className="rail"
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
            <Hanger />
            <div className="rail-card peek" data-front={isFront}>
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
              {isFront && <Peek item={item} open={open} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Shelf({ row, openId, onOpen }: Props) {
  return (
    <div className="shelf">
      <ul className="shelf-scroll">
        {row.items.map((item) => {
          const open = openId === item.id;
          return (
            <li key={item.id} className="shelf-tile peek" data-front="true">
              <button
                type="button"
                aria-label={describe(item)}
                aria-expanded={open}
                onClick={() => onOpen(open ? null : item.id)}
                onKeyDown={(e) => e.key === 'Escape' && onOpen(null)}
              >
                <ItemArt item={item} />
              </button>
              <Peek item={item} open={open} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The see-through layer over a card with the item's name and an Edit button. */
function Peek({ item, open }: { item: Item; open: boolean }) {
  return (
    <div className="peek-overlay" data-open={open}>
      <span className="peek-name">{item.name}</span>
      <a className="peek-edit" href={itemHref(item.id)}>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4" />
        </svg>
        Edit<span className="sr-only"> {describe(item)}</span>
      </a>
    </div>
  );
}

/** A wooden hanger with a brass hook. Its gradient and grain clip are defined once by the Closet screen. */
function Hanger() {
  return (
    <svg className="hanger" viewBox="0 0 112 32" aria-hidden="true">
      <path className="hanger-hook" d="M56 21V12q0-9 7-9t7 7" />
      <path className="hanger-bar" d={HANGER_BAR} />
      <g className="hanger-grain" clipPath="url(#hanger-clip)">
        <path d="M8 28.6C30 20.3 46 19.4 56 19.4s26 .9 48 9.2" stroke="#ffe2bf" strokeOpacity="0.45" strokeWidth="0.8" />
        <path d="M8 30.2C28 22.6 44 21.3 54 21.3c14-.2 30 1.5 50 9.1" strokeOpacity="0.45" strokeWidth="0.6" />
        <path d="M8 31.4C30 24.4 46 22.8 58 22.9s28 1.7 46 8.7" strokeOpacity="0.35" strokeWidth="0.5" />
        <path d="M20 27.2C30 23.4 38 22.4 44 22.3M70 22.2c8 .2 16 1.4 24 4.6" strokeOpacity="0.5" strokeWidth="0.5" />
        <path d="M30 24.9q4-1.5 8-.7-4 1-8 .7zM78 23.9q4-.7 8 .7-4 .7-8-.7z" strokeOpacity="0.5" strokeWidth="0.5" />
      </g>
      <circle cx="56" cy="21" r="2" className="hanger-pin" />
    </svg>
  );
}
