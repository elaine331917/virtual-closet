import { useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Photo } from '../db';
import { href } from '../router';

export default function Closet() {
  const photos = useLiveQuery(() => db.photos.orderBy('createdAt').reverse().toArray(), []);

  return (
    <>
      <header className="screen-head">
        <h1>Closet</h1>
      </header>
      {photos && photos.length > 0 && (
        <p className="muted">{photos.length === 1 ? '1 item' : `${photos.length} items`}</p>
      )}

      {photos && photos.length === 0 && (
        <div className="empty">
          <p>Your closet is empty.</p>
          <a className="button primary" href={href('add')}>
            Add your first item
          </a>
        </div>
      )}

      <ul className="grid">
        {photos?.map((p) => (
          <PhotoTile key={p.id} photo={p} />
        ))}
      </ul>
    </>
  );
}

function PhotoTile({ photo }: { photo: Photo }) {
  const url = useMemo(() => URL.createObjectURL(photo.image), [photo.image]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  return (
    <li>
      <img src={url} alt="" />
      <button className="delete" aria-label="Delete photo" onClick={() => db.photos.delete(photo.id)}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </li>
  );
}
