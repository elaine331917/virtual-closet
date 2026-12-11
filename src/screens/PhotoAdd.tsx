import { useEffect, useMemo, useRef, useState } from 'react';
import { db, type Item, type Photo } from '../db';
import { processPhoto, type ProcessedPhoto } from '../photo';
import { navigate } from '../router';
import { tagPhoto, setPasscode, type TagResult } from '../ai';
import { nearestColor } from '../color';
import { changedFields, tagsToItemFields, type Tags } from '../tags';
import TagForm from '../TagForm';

type Step =
  | { kind: 'pick' }
  | { kind: 'working'; label: string; photo?: ProcessedPhoto }
  | { kind: 'review'; photo: ProcessedPhoto; result: TagResult; suggested: Tags; attempt: number };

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

export function Preview({ blob }: { blob: Blob }) {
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
  const [passcode, setPass] = useState('');

  async function save(tags: Tags) {
    const now = Date.now();
    await db.transaction('rw', db.photos, db.items, async () => {
      const photoId = await db.photos.add({ image: photo.image, thumb: photo.thumb, createdAt: now } as Photo);
      const item: Item = {
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        source: 'photo',
        photoId,
        ...tagsToItemFields(tags),
        // Fields you changed from the AI suggestion, so later AI passes never overwrite them.
        editedFields: changedFields(suggested, tags),
      };
      await db.items.add(item);
    });
    navigate('closet');
  }

  const notice = result.ok ? (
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
  );

  return (
    <TagForm
      initial={suggested}
      onSave={save}
      top={
        <>
          <Preview blob={photo.thumb} />
          {notice}
        </>
      }
      footer={
        <button className="button secondary" type="button" onClick={onCancel}>
          Choose a different photo
        </button>
      }
    />
  );
}
