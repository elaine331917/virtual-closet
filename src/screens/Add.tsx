import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Item } from '../db';
import { href } from '../router';
import { presetColors, shapeById, templates, type ShapeId } from '../templates';
import ShapeIcon from '../templates/ShapeIcon';
import ColorPicker from '../ColorPicker';
import PhotoAdd from './PhotoAdd';
import Crown from '../Crown';

type Mode = 'templates' | 'photo';

export default function Add() {
  const [mode, setMode] = useState<Mode>('templates');
  // Open on Photo when a batch is waiting to be checked.
  const hasDrafts = useLiveQuery(async () => (await db.drafts.count()) > 0, [], false);
  useEffect(() => {
    if (hasDrafts) setMode('photo');
  }, [hasDrafts]);

  return (
    <>
      <Crown>
        <h1>Add items</h1>
      </Crown>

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


interface Draft {
  key: number;
  shape: ShapeId;
  colorName: string;
  hex: string;
}

/**
 * Bulk add. Each tap on a category adds one item (tap Shirt twice for two shirts) and selects it.
 * The color you pick applies only to the selected item, and new items start in the last color used.
 */
function TemplateAdd() {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [selectedKey, setSelectedKey] = useState<number | null>(null);
  const [nextColor, setNextColor] = useState({ colorName: presetColors[0].name, hex: presetColors[0].hex });
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<number | null>(null);
  const keyRef = useRef(0);

  const selected = drafts.find((d) => d.key === selectedKey) ?? null;
  const current = selected ?? nextColor;
  const n = drafts.length;
  const count = (k: number) => (k === 1 ? '1 item' : `${k} items`);
  const nameOf = (d: Draft) => {
    const same = drafts.filter((x) => x.shape === d.shape);
    return same.length > 1 ? `${shapeById[d.shape].name} ${same.indexOf(d) + 1}` : shapeById[d.shape].name;
  };

  function addShape(shape: ShapeId) {
    const key = ++keyRef.current;
    setAdded(null);
    setDrafts((ds) => [...ds, { key, shape, ...nextColor }]);
    setSelectedKey(key);
  }

  function pickColor(colorName: string, hex: string) {
    setNextColor({ colorName, hex });
    if (selectedKey != null) setDrafts((ds) => ds.map((d) => (d.key === selectedKey ? { ...d, colorName, hex } : d)));
  }

  function remove(key: number) {
    const rest = drafts.filter((d) => d.key !== key);
    setDrafts(rest);
    if (selectedKey === key) setSelectedKey(rest.at(-1)?.key ?? null);
  }

  async function addAll() {
    setBusy(true);
    const now = Date.now();
    const items: Item[] = drafts.map((d, i) => {
      const s = shapeById[d.shape];
      return {
        id: crypto.randomUUID(),
        createdAt: now - i, // the closet lists newest first, so this keeps the order you added them
        updatedAt: now - i,
        source: 'template',
        shape: s.id,
        category: s.category,
        slot: s.slot,
        color: d.hex,
        colorName: d.colorName,
        warmth: s.warmth,
        occasions: [...s.occasions],
        rainSafe: s.rainSafe,
        name: s.name,
        editedFields: [],
      };
    });
    try {
      await db.items.bulkAdd(items);
      setAdded(items.length);
      setDrafts([]);
      setSelectedKey(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <section className="field">
        <h2 className="step">1. Tap a category to add it</h2>
        <p className="muted small">Tap twice for two of the same.</p>
        <div className="shape-grid">
          {templates.map((s) => {
            const k = drafts.filter((d) => d.shape === s.id).length;
            return (
              <button
                key={s.id}
                className="shape-tile"
                data-on={k > 0}
                aria-label={k > 0 ? `Add ${s.name}, ${k} added` : `Add ${s.name}`}
                onClick={() => addShape(s.id)}
              >
                {k > 0 && (
                  <span className="check" aria-hidden="true">
                    {k}
                  </span>
                )}
                <ShapeIcon shape={s.id} color="#c9a27a" />
                <span>{s.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      <ColorPicker
        label={selected ? `2. Color for ${nameOf(selected)}` : '2. Color'}
        value={current}
        onChange={(c) => pickColor(c.colorName, c.hex)}
      />

      <section className="field">
        <h2 className="step">{n === 0 ? '3. Check what you’re adding' : `3. Adding ${count(n)}`}</h2>
        {n === 0 ? (
          <p className="preview-empty">Tap a category to start</p>
        ) : (
          <>
            <p className="muted small">Tap an item to change its color.</p>
            <ul className="preview-strip">
              {drafts.map((d) => (
                <li key={d.key}>
                  <button
                    className="draft"
                    aria-pressed={d.key === selectedKey}
                    aria-label={`${nameOf(d)}, ${d.colorName}`}
                    onClick={() => setSelectedKey(d.key)}
                  >
                    <ShapeIcon shape={d.shape} color={d.hex} size={36} />
                    {nameOf(d)}
                  </button>
                  <button className="draft-remove" aria-label={`Remove ${nameOf(d)}`} onClick={() => remove(d.key)}>
                    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                </li>
              ))}
            </ul>
          </>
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
