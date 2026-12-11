import { useEffect, useMemo, useRef, useState } from 'react';
import { db, type Item, type Photo } from '../db';
import { processPhoto, type ProcessedPhoto } from '../photo';
import { navigate } from '../router';
import { tagPhoto, setPasscode, type TagResult } from '../ai';
import { nearestColor } from '../color';
import { OCCASIONS, slotFor, WARMTH, type Tags } from '../tags';
import { categories } from '../templates';
import ColorPicker from '../ColorPicker';

type Step =
  | { kind: 'pick' }
  | { kind: 'working'; label: string; photo?: ProcessedPhoto }
  | { kind: 'review'; photo: ProcessedPhoto; result: TagResult; suggested: Tags; attempt: number };

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** One photo per upload: resize on the phone, AI suggests tags, you check them, then save. */
export default function PhotoAdd() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ kind: 'pick' });
  const [error, setError] = useState<string | null>(null);
  const attempts = useRef(0);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow picking the same file again
    if (!file) return;
    setError(null);
    setStep({ kind: 'working', label: 'Preparing photo…' });
    try {
      const photo = await processPhoto(file);
      await analyze(photo);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add that photo');
      setStep({ kind: 'pick' });
    }
  }

  async function analyze(photo: ProcessedPhoto) {
    setStep({ kind: 'working', label: 'Looking at your photo…', photo });
    const result = await tagPhoto(photo.small);
    const suggested: Tags = result.ok
      ? result.tags
      : { name: '', ...nearestColor(photo.center), warmth: 'medium', occasions: ['casual'], rainSafe: false };
    setStep({ kind: 'review', photo, result, suggested, attempt: ++attempts.current });
  }

  return (
    <div className="stack">
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={onPick} />

      {step.kind === 'pick' && (
        <>
          <div className="crop-guide">
            <p>
              <strong>One item per photo</strong>
              <br />
              Lay it flat or hang it up. Clothes only, no people.
            </p>
          </div>
          <button className="button primary" onClick={() => inputRef.current?.click()}>
            Upload a photo
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <p className="muted small">
            Photos are resized on your phone and location data is removed. AI suggests tags for you to check before
            saving.
          </p>
        </>
      )}

      {step.kind === 'working' && (
        <>
          {step.photo && <Preview blob={step.photo.thumb} />}
          <p className="working" role="status">
            <span className="spinner" aria-hidden="true" />
            {step.label}
          </p>
        </>
      )}

      {step.kind === 'review' && (
        <Review
          key={step.attempt}
          photo={step.photo}
          result={step.result}
          suggested={step.suggested}
          onRetry={(passcode) => {
            if (passcode) setPasscode(passcode);
            analyze(step.photo);
          }}
          onCancel={() => setStep({ kind: 'pick' })}
        />
      )}
    </div>
  );
}

function Preview({ blob }: { blob: Blob }) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <img className="photo-preview" src={url} alt="Your photo" />;
}

function Review({
  photo,
  result,
  suggested,
  onRetry,
  onCancel,
}: {
  photo: ProcessedPhoto;
  result: TagResult;
  suggested: Tags;
  onRetry: (passcode?: string) => void;
  onCancel: () => void;
}) {
  const [tags, setTags] = useState<Tags>(suggested);
  const [passcode, setPass] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const set = <K extends keyof Tags>(k: K, v: Tags[K]) => setTags((t) => ({ ...t, [k]: v }));

  async function save() {
    if (!tags.category) return;
    setSaving(true);
    const now = Date.now();
    // Fields you changed from the suggestion, so later AI passes never overwrite them.
    const editedFields = (['name', 'category', 'colorName', 'warmth', 'occasions', 'rainSafe'] as const).filter(
      (k) => JSON.stringify(tags[k]) !== JSON.stringify(suggested[k]),
    );
    const write = db.transaction('rw', db.photos, db.items, async () => {
      const photoId = await db.photos.add({ image: photo.image, thumb: photo.thumb, createdAt: now } as Photo);
      const item: Item = {
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        source: 'photo',
        photoId,
        category: tags.category,
        slot: slotFor[tags.category!],
        color: tags.hex,
        colorName: tags.colorName,
        warmth: tags.warmth,
        occasions: tags.occasions,
        rainSafe: tags.rainSafe,
        name: tags.name.trim() || categories.find((c) => c.id === tags.category)!.label,
        editedFields: [...editedFields],
      };
      await db.items.add(item);
    });
    // Never leave the button stuck on "Saving…": show what went wrong instead.
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Saving took too long. Close any other copies of the app (like a Safari tab) and try again.')), 10_000),
    );
    try {
      await Promise.race([write, timeout]);
      navigate('closet');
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
      <Preview blob={photo.thumb} />

      {result.ok ? (
        <p className="notice">AI filled in these tags. Check them and fix anything that’s off.</p>
      ) : result.reason === 'passcode' ? (
        <div className="notice">
          <label htmlFor="passcode">{result.message}</label>
          <div className="row">
            <input
              id="passcode"
              className="input"
              type="password"
              autoComplete="off"
              value={passcode}
              onChange={(e) => setPass(e.target.value)}
            />
            <button type="button" className="button secondary" disabled={!passcode} onClick={() => onRetry(passcode)}>
              Tag with AI
            </button>
          </div>
          <span className="muted small">Or fill in the tags yourself below.</span>
        </div>
      ) : (
        <div className="notice" role="alert">
          <span>{result.message}</span>
          <button type="button" className="button secondary" onClick={() => onRetry()}>
            Try AI again
          </button>
        </div>
      )}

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
        {saving ? 'Saving…' : 'Save item'}
      </button>
      <button className="button secondary" type="button" onClick={onCancel}>
        Choose a different photo
      </button>
    </form>
  );
}
