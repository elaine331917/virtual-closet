import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Draft } from '../db';
import { navigate, href } from '../router';
import { aiEnabled, setPasscode } from '../ai';
import type { Tags } from '../tags';
import TagForm from '../TagForm';
import {
  MAX_BATCH,
  addFiles,
  continueBatch,
  discardBatch,
  finishBatch,
  progressStore,
  retag,
  saveDraft,
  skipDraft,
  tagManually,
} from '../photoBatch';

const photos = (n: number) => (n === 1 ? '1 photo' : `${n} photos`);
const items = (n: number) => (n === 1 ? '1 item' : `${n} items`);

/**
 * Upload one photo or a batch. Each photo is resized on the phone, AI suggests tags in the background,
 * and you check them one at a time before anything is saved. One item per photo.
 */
export default function PhotoAdd() {
  const inputRef = useRef<HTMLInputElement>(null);
  const drafts = useLiveQuery(() => db.drafts.orderBy('order').toArray(), []);
  const progress = useSyncExternalStore(progressStore.subscribe, progressStore.get);
  // Each new photo in a batch starts at the top, with its picture in view.
  const currentId = drafts?.[0]?.id;
  useEffect(() => {
    if (currentId) window.scrollTo(0, 0);
  }, [currentId]);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = ''; // allow picking the same files again
    if (files.length) void addFiles(files, drafts?.length ?? 0);
  }

  if (!drafts) return null;

  const input = <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={onPick} />;
  const problems = (progress.leftOut > 0 || progress.failed > 0) && (
    <p className="notice" role="alert">
      {progress.leftOut > 0 && <span>Up to {MAX_BATCH} photos at a time, so {photos(progress.leftOut)} were left out. Add them after this batch.</span>}
      {progress.failed > 0 && <span>{photos(progress.failed)} couldn’t be opened, so they were left out.</span>}
    </p>
  );

  // Drafts from an earlier visit: ask before carrying on.
  if (drafts.length > 0 && !progress.active) {
    return <Resume drafts={drafts} />;
  }

  // Nothing waiting to be checked.
  if (drafts.length === 0) {
    if (progress.preparing > 0) {
      return (
        <div className="stack">
          {input}
          {progress.done > 0 && (
            <p className="batch-progress" role="status">
              <strong>
                Photo {progress.done + 1} of {progress.done + progress.preparing}
              </strong>
            </p>
          )}
          <Working label={progress.preparing > 1 ? `Preparing ${photos(progress.preparing)}…` : 'Preparing photo…'} />
        </div>
      );
    }
    return (
      <div className="stack">
        {input}
        {progress.added > 0 && progress.done > 1 && (
          <p className="notice batch-done" role="status">
            <strong>Added {items(progress.added)} to your closet.</strong>
            <a href={href('closet')} onClick={finishBatch}>
              View closet
            </a>
          </p>
        )}
        {problems}
        <div className="crop-guide">
          <p>
            <strong>One item per photo</strong>
            <br />
            Lay it flat or hang it up. Clothes only, no people.
          </p>
        </div>
        <button className="button primary" onClick={() => inputRef.current?.click()}>
          Upload photos
        </button>
        <p className="muted small">
          Pick one photo or up to {MAX_BATCH} at once. Photos are resized on your phone and location data is removed.{' '}
          {aiEnabled() ? 'AI suggests tags, and you check each photo before it’s saved.' : 'You fill in the tags before each photo is saved.'}
        </p>
      </div>
    );
  }

  const current = drafts[0];
  const total = progress.done + drafts.length + progress.preparing;
  const stillTagging = drafts.slice(1).filter((d) => d.status === 'tagging').length;

  async function afterSave() {
    // A single photo goes straight to the closet, as before. A batch shows its count at the end.
    if (total === 1) {
      finishBatch();
      navigate('closet');
    }
  }

  return (
    <div className="stack">
      {input}
      {total > 1 && (
        <p className="batch-progress" role="status">
          <strong>
            Photo {progress.done + 1} of {total}
          </strong>
          {stillTagging > 0 && <span className="muted"> · {stillTagging} still tagging</span>}
          {progress.preparing > 0 && <span className="muted"> · {progress.preparing} being prepared</span>}
        </p>
      )}
      {problems}
      {current.status === 'tagging' || !current.result || !current.suggested ? (
        <>
          <Preview blob={current.thumb} />
          <Working label="Looking at your photo…" />
          <button className="button secondary" onClick={() => void tagManually(current)}>
            Fill in tags myself
          </button>
        </>
      ) : (
        <Review
          key={current.id}
          draft={current}
          result={current.result}
          suggested={current.suggested}
          batch={total > 1}
          others={drafts.slice(1)}
          onSaved={afterSave}
        />
      )}
    </div>
  );
}

function Working({ label }: { label: string }) {
  return (
    <p className="working" role="status">
      <span className="spinner" aria-hidden="true" />
      {label}
    </p>
  );
}

export function Preview({ blob }: { blob: Blob }) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <img className="photo-preview" src={url} alt="Your photo" />;
}

function Thumb({ blob }: { blob: Blob }) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <img src={url} alt="" />;
}

function Resume({ drafts }: { drafts: Draft[] }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="stack">
      <div className="notice">
        <strong>You have {photos(drafts.length)} from your last batch that aren’t saved yet.</strong>
        <ul className="resume-thumbs" aria-hidden="true">
          {drafts.slice(0, 8).map((d) => (
            <li key={d.id}>
              <Thumb blob={d.thumb} />
            </li>
          ))}
        </ul>
      </div>
      <button className="button primary" onClick={() => continueBatch(drafts)}>
        Continue checking
      </button>
      {confirming ? (
        <ConfirmDiscard count={drafts.length} onCancel={() => setConfirming(false)} />
      ) : (
        <button className="button secondary" onClick={() => setConfirming(true)}>
          Discard them
        </button>
      )}
    </div>
  );
}

function ConfirmDiscard({ count, onCancel }: { count: number; onCancel: () => void }) {
  return (
    <div className="confirm" role="alertdialog" aria-labelledby="discard-text">
      <p id="discard-text">
        Discard {photos(count)} you haven’t saved? They stay in your phone’s photo library.
      </p>
      <div className="row">
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="button danger" onClick={() => void discardBatch()} autoFocus>
          Discard
        </button>
      </div>
    </div>
  );
}

function Review({
  draft,
  result,
  suggested,
  batch,
  others,
  onSaved,
}: {
  draft: Draft;
  result: NonNullable<Draft['result']>;
  suggested: Tags;
  batch: boolean;
  /** The rest of the batch, so a passcode entered here tags them too. */
  others: Draft[];
  onSaved: () => void;
}) {
  const [passcode, setPass] = useState('');
  const [confirming, setConfirming] = useState(false);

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
        <button
          type="button"
          className="button secondary"
          disabled={!passcode}
          onClick={() => {
            setPasscode(passcode);
            // Everything else that was waiting on the passcode gets tagged too.
            void retag([draft, ...others.filter((d) => d.result && !d.result.ok && d.result.reason === 'passcode')]);
          }}
        >
          Tag with AI
        </button>
      </div>
      <span className="muted small">Or fill in the tags yourself below.</span>
    </div>
  ) : result.reason === 'off' ? (
    <div className="notice">
      <span>{result.message}</span>
      {/* Turned on since this photo was prepared. */}
      {aiEnabled() && (
        <button type="button" className="button secondary" onClick={() => void retag([draft])}>
          Tag with AI
        </button>
      )}
    </div>
  ) : (
    <div className="notice" role="alert">
      <span>{result.message}</span>
      <button type="button" className="button secondary" onClick={() => void retag([draft])}>
        Try AI again
      </button>
    </div>
  );

  return (
    <TagForm
      initial={suggested}
      saveLabel={batch ? 'Save & next' : 'Save item'}
      onSave={async (tags) => {
        await saveDraft(draft, tags);
        onSaved();
      }}
      top={
        <>
          <Preview blob={draft.thumb} />
          {notice}
        </>
      }
      footer={
        <>
          <button className="button secondary" type="button" onClick={() => void skipDraft(draft)}>
            {batch ? 'Skip this photo' : 'Choose a different photo'}
          </button>
          {batch &&
            (confirming ? (
              <ConfirmDiscard count={others.length + 1} onCancel={() => setConfirming(false)} />
            ) : (
              <button type="button" className="text-button" onClick={() => setConfirming(true)}>
                Stop and discard the rest
              </button>
            ))}
        </>
      }
    />
  );
}
