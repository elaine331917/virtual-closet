import { useState, type ReactNode } from 'react';
import { OCCASIONS, WARMTH, type Tags } from './tags';
import { categories } from './templates';
import ColorPicker from './ColorPicker';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/**
 * The tag editor, shared by "add a photo" and "edit an item".
 * onSave should throw if it fails; the form then shows why and lets you try again.
 */
export default function TagForm({
  initial,
  top,
  footer,
  saveLabel = 'Save item',
  onSave,
}: {
  initial: Tags;
  /** Shown above the fields. A function gets the current values, e.g. to recolor a preview. */
  top?: ReactNode | ((tags: Tags) => ReactNode);
  footer?: ReactNode;
  saveLabel?: string;
  onSave: (tags: Tags) => Promise<void>;
}) {
  const [tags, setTags] = useState<Tags>(initial);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const set = <K extends keyof Tags>(k: K, v: Tags[K]) => setTags((t) => ({ ...t, [k]: v }));

  async function save() {
    if (!tags.category) return;
    setSaving(true);
    setSaveError(null);
    // Never leave the button stuck on "Saving…": show what went wrong instead.
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Saving took too long. Close any other copies of the app (like a Safari tab) and try again.')), 10_000),
    );
    try {
      await Promise.race([onSave({ ...tags, name: tags.name.trim() }), timeout]);
    } catch (err) {
      const e = err as { name?: string; message?: string };
      setSaveError(`Couldn’t save: ${e.message || e.name || 'unknown error'}${e.name && e.name !== 'Error' ? ` (${e.name})` : ''}`);
      setSaving(false);
    }
  }

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {typeof top === 'function' ? top(tags) : top}

      <section className="field">
        <label className="step" htmlFor="item-name">
          Name
        </label>
        <input
          id="item-name"
          className="input"
          value={tags.name}
          placeholder="e.g. Hoodie"
          maxLength={30}
          onChange={(e) => set('name', e.target.value)}
        />
        <span className="muted small">Just the item. The color is its own tag.</span>
      </section>

      <section className="field">
        <h2 className="step" id="cat-label">
          Category{!tags.category && <span className="muted-inline"> (pick one)</span>}
        </h2>
        <div className="wrap-chips" role="group" aria-labelledby="cat-label">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              className="chip"
              aria-pressed={tags.category === c.id}
              onClick={() => set('category', c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </section>

      <ColorPicker label="Color" value={tags} onChange={(c) => setTags((t) => ({ ...t, ...c }))} />

      <section className="field">
        <h2 className="step" id="warmth-label">
          Warmth
        </h2>
        <div className="segmented three" role="group" aria-labelledby="warmth-label">
          {WARMTH.map((w) => (
            <button key={w} type="button" aria-pressed={tags.warmth === w} onClick={() => set('warmth', w)}>
              {cap(w)}
            </button>
          ))}
        </div>
      </section>

      <section className="field">
        <h2 className="step" id="occ-label">
          Occasions
        </h2>
        <div className="wrap-chips" role="group" aria-labelledby="occ-label">
          {OCCASIONS.map((o) => {
            const on = tags.occasions.includes(o);
            return (
              <button
                key={o}
                type="button"
                className="chip"
                aria-pressed={on}
                onClick={() => set('occasions', on ? tags.occasions.filter((x) => x !== o) : [...tags.occasions, o])}
              >
                {cap(o)}
              </button>
            );
          })}
        </div>
      </section>

      <label className="check-row">
        <input type="checkbox" checked={tags.rainSafe} onChange={(e) => set('rainSafe', e.target.checked)} />
        Good in the rain
      </label>

      {saveError && (
        <p className="error" role="alert">
          {saveError}
        </p>
      )}
      <button className="button primary" type="submit" disabled={!tags.category || saving}>
        {saving ? 'Saving…' : saveLabel}
      </button>
      {footer}
    </form>
  );
}
