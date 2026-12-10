import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Photo } from './db';
import { resizePhoto } from './photo';

export default function App() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photos = useLiveQuery(() => db.photos.orderBy('createdAt').reverse().toArray(), []);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow picking the same file again
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const image = await resizePhoto(file);
      await db.photos.add({ image, createdAt: Date.now() } as Photo);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add that photo');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <header>
        <h1>Closet</h1>
      </header>

      <button className="add" onClick={() => inputRef.current?.click()} disabled={busy}>
        {busy ? 'Adding…' : 'Add photo'}
      </button>
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={onPick} />
      {error && <p className="error">{error}</p>}

      {photos && photos.length === 0 && (
        <p className="empty">No photos yet. Tap “Add photo” to take one or pick from your library.</p>
      )}

      <ul className="grid">
        {photos?.map((p) => (
          <PhotoTile key={p.id} photo={p} />
        ))}
      </ul>
    </main>
  );
}

function PhotoTile({ photo }: { photo: Photo }) {
  const url = useMemo(() => URL.createObjectURL(photo.image), [photo.image]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  return (
    <li>
      <img src={url} alt="" />
      <button className="delete" aria-label="Delete photo" onClick={() => db.photos.delete(photo.id)}>
        ×
      </button>
    </li>
  );
}
