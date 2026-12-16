import { useEffect, useRef } from 'react';
import { launch } from './launch';
import { useRoute, type Tab } from './router';
import TabBar from './TabBar';
import Closet from './screens/Closet';
import Add from './screens/Add';
import Outfits from './screens/Outfits';
import Settings from './screens/Settings';
import ItemEdit from './screens/ItemEdit';
import Screen, { useTransitionDir } from './Screen';

const screens = { closet: Closet, add: Add, outfits: Outfits, settings: Settings };
// Tabs left to right; editing an item sits just past the Closet tab.
const rank = { closet: 0, item: 0.5, add: 1, outfits: 2, settings: 3 };

function TabScreen({ tab }: { tab: Tab }) {
  const View = screens[tab];
  return <View />;
}

export default function App() {
  const route = useRoute();
  const key = route.name === 'item' ? `item/${route.id}` : route.name;
  const mainRef = useRef<HTMLElement>(null);
  const dir = useTransitionDir(key, rank[route.name]);

  useEffect(() => {
    launch.firstScreen = false;
  }, []);

  // On tab change, start at the top and move focus to the new screen for screen readers.
  useEffect(() => {
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [key]);

  return (
    <>
      <main ref={mainRef} tabIndex={-1}>
        <Screen key={key} dir={dir}>
          {route.name === 'item' ? <ItemEdit id={route.id} /> : <TabScreen tab={route.name} />}
        </Screen>
      </main>
      {/* Editing an item happens inside the Closet tab. */}
      <TabBar active={route.name === 'item' ? 'closet' : route.name} />
    </>
  );
}
