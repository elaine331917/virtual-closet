import { href, type Route } from './router';

const tabs: { route: Route; label: string; icon: string }[] = [
  { route: 'closet', label: 'Closet', icon: 'M12 6a2 2 0 1 1 2 2c-1 0-2 .6-2 1.5V10l9 6.5a1 1 0 0 1-.6 1.5H3.6a1 1 0 0 1-.6-1.5L12 10' },
  { route: 'add', label: 'Add', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v8M8 12h8' },
  {
    route: 'outfits',
    label: 'Outfits',
    icon: 'M20.4 3.5 16 2a4 4 0 0 1-8 0L3.6 3.5a2 2 0 0 0-1.3 2.2l.6 3.5a1 1 0 0 0 1 .8H6v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10h2.2a1 1 0 0 0 1-.8l.6-3.5a2 2 0 0 0-1.3-2.2z',
  },
];

export default function TabBar({ active }: { active: Route }) {
  return (
    <nav className="tabbar" aria-label="Main">
      {tabs.map((t) => (
        <a key={t.route} href={href(t.route)} aria-current={t.route === active ? 'page' : undefined}>
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path d={t.icon} />
          </svg>
          {t.label}
        </a>
      ))}
    </nav>
  );
}
