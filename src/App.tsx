import { useEffect, useRef } from 'react';
import { useRoute } from './router';
import TabBar from './TabBar';
import Closet from './screens/Closet';
import Add from './screens/Add';
import Outfits from './screens/Outfits';

const screens = { closet: Closet, add: Add, outfits: Outfits };

export default function App() {
  const route = useRoute();
  const Screen = screens[route];
  const mainRef = useRef<HTMLElement>(null);

  // On tab change, start at the top and move focus to the new screen for screen readers.
  useEffect(() => {
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [route]);

  return (
    <>
      <main ref={mainRef} tabIndex={-1}>
        <Screen />
      </main>
      <TabBar active={route} />
    </>
  );
}
