import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * The wardrobe doors that swing open over the Closet when the app launches: shut for a moment, then open
 * toward you in 0.8s while the inside brightens (about 1.1s in all). Covers the screen from the bottom of
 * the crown down. The Closet leaves it out when Reduce Motion is on.
 */
export default function WardrobeDoors({ crown, onDone }: { crown: RefObject<HTMLElement | null>; onDone: () => void }) {
  const [top, setTop] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = crown.current;
    if (!el) return;
    // Below the crown and its 10px molding.
    const measure = () => setTop(el.getBoundingClientRect().bottom + 10);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // In case the animation never ends (a hidden tab pauses it).
    const fallback = setTimeout(onDone, 2500);
    return () => {
      observer.disconnect();
      clearTimeout(fallback);
    };
  }, [crown, onDone]);

  return (
    <div className="doors" style={{ top: top ?? 0 }} aria-hidden="true">
      <div className="doors-dim" />
      <div className="door door-left">
        <DoorPanel />
        <span className="door-knob" />
      </div>
      <div className="door door-right" onAnimationEnd={onDone}>
        <DoorPanel />
        <span className="door-keyhole" />
      </div>
    </div>
  );
}

function DoorPanel() {
  return (
    <div className="door-panel">
      <svg className="door-carving" viewBox="0 0 80 40">
        <path d="M40 36c-7-8-7-22 0-30 7 8 7 22 0 30z" className="door-carving-bud" />
        <path d="M40 36c-10 0-16-10-26-8-6 1-8-6-3-9M40 36c10 0 16-10 26-8 6 1 8-6 3-9" />
      </svg>
    </div>
  );
}
