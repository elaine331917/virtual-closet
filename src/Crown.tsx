import type { ReactNode, Ref } from 'react';

/**
 * The carved walnut crown at the top of every screen, like the top of a vintage wardrobe.
 * On the Closet it sits inside the wardrobe; elsewhere (`page`) it bleeds to the screen edges above a parchment page.
 */
export default function Crown({ ref, page = true, children }: { ref?: Ref<HTMLElement>; page?: boolean; children: ReactNode }) {
  return (
    <header ref={ref} className={page ? 'crown page-crown' : 'crown'}>
      <svg className="crown-carving" viewBox="0 0 140 36" aria-hidden="true">
        <path className="crown-carving-bud" d="M70 31c-9-8-9-20 0-27 9 7 9 19 0 27z" />
        <path d="M70 31c-12 0-20-10-30-8-8 2-10 9-18 7-6-2-6-9 0-11M70 31c12 0 20-10 30-8 8 2 10 9 18 7 6-2 6-9 0-11M64 17c-8-4-12-10-8-13M76 17c8-4 12-10 8-13M30 19c6-5 14-5 18-1M110 19c-6-5-14-5-18-1" />
        <circle cx="70" cy="19" r="2.6" className="crown-carving-pin" />
      </svg>
      {children}
    </header>
  );
}
