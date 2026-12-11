import type { Item } from '../db';
import ItemArt from '../ItemArt';
import { arrange } from './engine';

/** Top above bottom in the middle; jacket, accessories and shoes down the side. */
export default function Collage({ items, compact = false }: { items: Item[]; compact?: boolean }) {
  const { main, side } = arrange(items);
  return (
    <figure className={compact ? 'collage compact' : 'collage'} aria-label={`Outfit: ${items.map((i) => i.name).join(', ')}`}>
      <div className="collage-main" data-count={main.length}>
        {main.map((i) => (
          <ItemArt key={i.id} item={i} />
        ))}
      </div>
      {side.length > 0 && (
        <div className="collage-side" data-count={side.length}>
          {side.map((i) => (
            <ItemArt key={i.id} item={i} />
          ))}
        </div>
      )}
    </figure>
  );
}
