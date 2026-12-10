import { useRef, useState } from 'react';
import { db, type Photo } from '../db';
import { resizePhoto } from '../photo';
import { navigate } from '../router';

type Mode = 'templates' | 'photo';

export default function Add() {
  const [mode, setMode] = useState<Mode>('photo');

  return (
    <>
      <header className="screen-head">
        <h1>Add items</h1>
      </header>

      <div className="segmented" role="tablist" aria-label="How to add">
        {(['templates', 'photo'] as const).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}>
            {m === 'templates' ? 'Templates' : 'Photo'}
          </button>
        ))}
      </div>

      {mode === 'templates' ? (
        <p className="placeholder">Clothing templates arrive in Milestone 3: pick shapes and a color, then add them all at once.</p>
      ) : (
        <PhotoAdd />
      )}
    </>
  );
}

function PhotoAdd() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow picking the same file again
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const image = await resizePhoto(file);
      await db.photos.add({ image, createdAt: Date.now() } as Photo);
      navigate('closet');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add that photo');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="crop-guide">
        <p>
          <strong>Lay one item flat</strong>
          <br />
          Clothes only, no people.
        </p>
      </div>
      <button className="button primary" onClick={() => inputRef.current?.click()} disabled={busy}>
        {busy ? 'Adding…' : 'Take or choose a photo'}
      </button>
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={onPick} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="muted small">Photos are resized on your phone and location data is removed.</p>
    </div>
  );
}
