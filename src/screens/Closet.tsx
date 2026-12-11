import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Category, type Item } from '../db';
import { href, itemHref } from '../router';
import { categories } from '../templates';
import ShapeIcon from '../templates/ShapeIcon';

export default function Closet() {
  const [filter, setFilter] = useState<Category | 'all'>('all');
  const items = useLiveQuery(() => db.items.orderBy('createdAt').reverse().toArray(), []);
  const shown = filter === 'all' ? items : items?.filter((i) => i.category === filter);
  const count = (k: number) => (k === 1 ? '1 item' : `${k} items`);

  return (
    <>
      <header className="screen-head">
        <h1>Closet</h1>
      </header>

      {items && items.length === 0 && (
        <div className="empty">
          <p>Your closet is empty.</p>
          <a className="button primary" href={href('add')}>
            Add your first item
          </a>
        </div>
      )}

      {items && items.length > 0 && (
        <>
          <div className="chips" role="group" aria-label="Show category">
            {[{ id: 'all' as const, label: 'All' }, ...categories].map((c) => (
              <button key={c.id} className="chip" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
          <p className="muted" aria-live="polite">
            {count(shown!.length)}
          </p>
        </>
      )}

      <ul className="grid">
        {shown?.map((item) => (
          <ItemTile key={item.id} item={item} />
        ))}
      </ul>
    </>
  );
}

function ItemTile({ item }: { item: Item }) {
  return (
    <li>
      <a className="tile-link" href={itemHref(item.id)}>
        <div className="tile">
          {item.photoId != null ? (
            <PhotoImage photoId={item.photoId} />
          ) : item.shape ? (
            <ShapeIcon shape={item.shape} color={item.color ?? '#e6dfe3'} size={72} />
          ) : null}
        </div>
        <p className="tile-name">
          {item.color && <span className="dot" style={{ background: item.color }} aria-hidden="true" />}
          <span>{item.name}</span>
          {item.colorName && <span className="sr-only">, {item.colorName}</span>}
          <span className="sr-only">, edit</span>
        </p>
      </a>
    </li>
  );
}

function PhotoImage({ photoId }: { photoId: number }) {
  const photo = useLiveQuery(() => db.photos.get(photoId), [photoId]);
  const url = useMemo(() => (photo ? URL.createObjectURL(photo.thumb ?? photo.image) : null), [photo]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  return url ? <img src={url} alt="" /> : null;
}
