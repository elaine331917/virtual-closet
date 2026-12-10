import { useRef, useState } from 'react';
import { db, photoItem, type Item, type Photo } from '../db';
import { href } from '../router';
import { presetColors, shapes, type ShapeId } from '../templates';
import ShapeIcon from '../templates/ShapeIcon';
import { resizePhoto } from '../photo';
import { navigate } from '../router';

type Mode = 'templates' | 'photo';

export default function Add() {
  const [mode, setMode] = useState<Mode>('templates');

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
        <TemplateAdd />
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
      await db.transaction('rw', db.photos, db.items, async () => {
        const createdAt = Date.now();
        const photoId = await db.photos.add({ image, createdAt } as Photo);
        await db.items.add(photoItem(photoId, createdAt));
      });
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

const CUSTOM = 'Custom';

/** Bulk add: pick several shapes and one color, check the preview, add them all at once. */
function TemplateAdd() {
  const [selected, setSelected] = useState<ShapeId[]>([]);
  const [colorName, setColorName] = useState(presetColors[0].name);
  const [customHex, setCustomHex] = useState('#7a4fa0');
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<number | null>(null);

  const color = colorName === CUSTOM ? customHex : presetColors.find((c) => c.name === colorName)!.hex;
  const picked = shapes.filter((s) => selected.includes(s.id)); // keep shape order
  const n = picked.length;
  const count = (k: number) => (k === 1 ? '1 item' : `${k} items`);

  function toggle(id: ShapeId) {
    setAdded(null);
    setSelected((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]));
  }

  async function addAll() {
    setBusy(true);
    const now = Date.now();
    const items: Item[] = picked.map((s, i) => ({
      id: crypto.randomUUID(),
      createdAt: now - i, // the closet lists newest first, so this keeps shape order
      updatedAt: now - i,
      source: 'template',
      shape: s.id,
      category: s.category,
      slot: s.slot,
      color,
      colorName,
      warmth: s.warmth,
      occasions: [...s.occasions],
      rainSafe: s.rainSafe,
      name: s.name,
      editedFields: [],
    }));
    try {
      await db.items.bulkAdd(items);
      setAdded(items.length);
      setSelected([]); // ready for the next color
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <section className="field">
        <h2 className="step">1. Pick shapes</h2>
        <div className="shape-grid">
          {shapes.map((s) => {
            const on = selected.includes(s.id);
            return (
              <button key={s.id} className="shape-tile" aria-pressed={on} onClick={() => toggle(s.id)}>
                {on && (
                  <span className="check" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10" /></svg>
                  </span>
                )}
                <ShapeIcon shape={s.id} color={on ? color : '#e6dfe3'} />
                <span>{s.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="field">
        <h2 className="step" id="color-label">
          2. Pick a color: <span className="muted-inline">{colorName === CUSTOM ? `Custom ${customHex.toUpperCase()}` : colorName}</span>
        </h2>
        <div className="swatches" role="group" aria-labelledby="color-label">
          {presetColors.map((c) => (
            <button
              key={c.name}
              className="swatch"
              aria-label={c.name}
              aria-pressed={colorName === c.name}
              style={{ background: c.hex }}
              onClick={() => setColorName(c.name)}
            />
          ))}
          <label
            className="swatch custom"
            data-on={colorName === CUSTOM}
            style={colorName === CUSTOM ? { background: customHex } : undefined}
          >
            <input
              type="color"
              aria-label={colorName === CUSTOM ? 'Custom color, selected' : 'Custom color'}
              value={customHex}
              onInput={(e) => {
                setCustomHex(e.currentTarget.value);
                setColorName(CUSTOM);
              }}
              onChange={() => setColorName(CUSTOM)}
            />
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12" /></svg>
          </label>
        </div>
      </section>

      <section className="field">
        <h2 className="step">{n === 0 ? '3. Check what you’re adding' : `3. Adding ${count(n)} (tap one to remove it)`}</h2>
        {n === 0 ? (
          <p className="preview-empty">Pick at least one shape</p>
        ) : (
          <ul className="preview-strip">
            {picked.map((s) => (
              <li key={s.id}>
                <button aria-label={`Remove ${s.name}`} onClick={() => toggle(s.id)}>
                  <ShapeIcon shape={s.id} color={color} size={36} />
                  {s.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <button className="button primary" disabled={n === 0 || busy} onClick={addAll}>
        {busy ? 'Adding…' : n === 0 ? 'Add items' : `Add ${count(n)}`}
      </button>
      <p className="added" role="status">
        {added != null && (
          <>
            Added {count(added)}. <a href={href('closet')}>View closet</a>
          </>
        )}
      </p>
    </div>
  );
}
