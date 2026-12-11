import { useEffect, useRef } from 'react';
import { useRoute, type Tab } from './router';
import TabBar from './TabBar';
import Closet from './screens/Closet';
import Add from './screens/Add';
import Outfits from './screens/Outfits';
import ItemEdit from './screens/ItemEdit';

const screens = { closet: Closet, add: Add, outfits: Outfits };

function TabScreen({ tab }: { tab: Tab }) {
  const Screen = screens[tab];
  return <Screen />;
}

export default function App() {
  const route = useRoute();
  const key = route.name === 'item' ? `item/${route.id}` : route.name;
  const mainRef = useRef<HTMLElement>(null);

  // On tab change, start at the top and move focus to the new screen for screen readers.
  useEffect(() => {
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [key]);

  return (
    <>
      <main ref={mainRef} tabIndex={-1}>
        {route.name === 'item' ? <ItemEdit key={key} id={route.id} /> : <TabScreen tab={route.name} />}
      </main>
      {/* Editing an item happens inside the Closet tab. */}
      <TabBar active={route.name === 'item' ? 'closet' : route.name} />
    </>
  );
}
