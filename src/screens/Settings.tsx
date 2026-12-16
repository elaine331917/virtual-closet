import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { aiEnabled, getPasscode, setAiEnabled } from '../ai';
import {
  applyBackup,
  BackupError,
  exportBackup,
  isEmptyPlan,
  planFor,
  readBackup,
  type Backup,
  type ImportResult,
  type MergePlan,
} from '../backup';
import { db } from '../db';
import { CitySearch } from '../outfits/WeatherAuto';
import { getCity, setCity } from '../weather';
import Crown from '../Crown';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const join = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);
const megabytes = (bytes: number) => {
  const mb = bytes / 1_000_000;
  return mb < 0.1 ? 'under 0.1 MB' : `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
};
const message = (err: unknown, fallback: string) => {
  if (err instanceof BackupError) return err.message;
  console.error(err);
  return fallback;
};

/** Settings tab: the weather city, the AI switch, and closet backups. */
export default function Settings() {
  return (
    <>
      <Crown>
        <div className="crown-title">
          <h1>Settings</h1>
          <p>Version {__APP_VERSION__}</p>
        </div>
      </Crown>
      <ul className="settings-list">
        <Location />
        <EnableAi />
        <ExportImport />
      </ul>
    </>
  );
}

/** The city used for today's weather on the New outfit form. */
function Location() {
  const [city, setSaved] = useState(() => getCity());
  const [picking, setPicking] = useState(false);
  const rowRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    setPicking(false);
    rowRef.current?.focus();
  };
  return (
    <li>
      <button ref={rowRef} type="button" className="setting-row" aria-expanded={picking} onClick={() => setPicking((p) => !p)}>
        <span className="setting-title">Location</span>
        <span className="setting-value">
          {city?.name ?? 'Not set'}
          <svg className="stroke-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d={picking ? 'M6 15l6-6 6 6' : 'M9 6l6 6-6 6'} />
          </svg>
        </span>
      </button>
      {picking && (
        <CitySearch
          onCancel={close}
          onPick={(c) => {
            setCity(c);
            setSaved(c);
            close();
          }}
        />
      )}
    </li>
  );
}

/** Photo tags and outfit picks. Off, photos get manual tags and the outfit rules pick alone. */
function EnableAi() {
  const [on, setOn] = useState(aiEnabled);
  return (
    <li>
      <button
        type="button"
        className="setting-row"
        role="switch"
        aria-checked={on}
        onClick={() => {
          setAiEnabled(!on);
          setOn(!on);
        }}
      >
        <span className="setting-title">Enable AI</span>
        <span className="switch" />
      </button>
      {on && !getPasscode() && <p className="muted small">You’ll be asked for the passcode when you add a photo.</p>}
    </li>
  );
}

type BackupState =
  | { kind: 'idle'; error?: string }
  | { kind: 'working'; label: string }
  | { kind: 'ready'; file: File; items: number; note?: string }
  | { kind: 'review'; backup: Backup; plan: MergePlan }
  | { kind: 'done'; result: ImportResult; plan: MergePlan };

function ExportImport() {
  const [state, setState] = useState<BackupState>({ kind: 'idle' });
  const saveRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const empty = useLiveQuery(async () => (await db.items.count()) + (await db.outfits.count()) === 0, []);
  const working = (label: string) => setState({ kind: 'working', label });

  useEffect(() => {
    if (state.kind === 'ready') saveRef.current?.focus();
  }, [state.kind]);

  async function pack() {
    working('Packing…');
    try {
      const backup = await exportBackup((done, total) => working(`Packing photo ${done} of ${total}…`));
      setState({ kind: 'ready', ...backup });
    } catch (err) {
      setState({ kind: 'idle', error: message(err, 'The backup couldn’t be made. Try again.') });
    }
  }

  // A second tap, because iPhones only open the share sheet right after one and packing can take a while.
  async function save(file: File, items: number) {
    const note = await shareOrDownload(file);
    if (note) setState({ kind: 'ready', file, items, note });
  }

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow picking the same file again
    if (!file) return;
    working('Opening the backup…');
    try {
      const backup = await readBackup(file);
      setState({ kind: 'review', backup, plan: await planFor(backup) });
    } catch (err) {
      setState({ kind: 'idle', error: message(err, 'That file couldn’t be opened. Try again.') });
    }
  }

  async function run(backup: Backup, plan: MergePlan) {
    working('Importing…');
    try {
      const result = await applyBackup(backup, plan, (done, total) => working(`Importing item ${done} of ${total}…`));
      setState({ kind: 'done', result, plan });
    } catch (err) {
      setState({ kind: 'idle', error: message(err, 'The import didn’t finish. Import the same file again to add the rest.') });
    }
  }

  return (
    <li>
      <h2 className="setting-title">Export / Import</h2>
      <input ref={inputRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => void onPick(e)} />
      <div role="status">
        {state.kind === 'working' && (
          <p className="working">
            <span className="spinner" aria-hidden="true" />
            {state.label}
          </p>
        )}
        {state.kind === 'ready' && (
          <>
            <p>
              <strong>
                Backup ready: {count(state.items, 'item')}, {megabytes(state.file.size)}
              </strong>
            </p>
            <p className="muted small">{state.note ?? 'It includes your photos, so keep it somewhere private.'}</p>
          </>
        )}
        {state.kind === 'done' && <Done result={state.result} plan={state.plan} />}
      </div>
      {state.kind === 'idle' && state.error && (
        <p className="error" role="alert">
          {state.error}
        </p>
      )}
      {state.kind === 'review' ? (
        <Review
          backup={state.backup}
          plan={state.plan}
          onCancel={() => setState({ kind: 'idle' })}
          onImport={() => void run(state.backup, state.plan)}
        />
      ) : state.kind === 'ready' ? (
        <div className="row">
          <button type="button" className="button secondary" onClick={() => setState({ kind: 'idle' })}>
            {state.note ? 'Done' : 'Cancel'}
          </button>
          <button ref={saveRef} type="button" className="button primary" onClick={() => void save(state.file, state.items)}>
            Save file
          </button>
        </div>
      ) : (
        <div className="row">
          <button type="button" className="button secondary" disabled={empty !== false || state.kind === 'working'} onClick={() => void pack()}>
            Export
          </button>
          <button type="button" className="button secondary" disabled={state.kind === 'working'} onClick={() => inputRef.current?.click()}>
            Import
          </button>
        </div>
      )}
    </li>
  );
}

/** The share sheet where it takes files (iPhone), otherwise a download. Returns what to tell the user, or nothing if they cancelled. */
async function shareOrDownload(file: File): Promise<string | undefined> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'Shared. Check that the file is where you saved it before you delete anything.';
    } catch (err) {
      if ((err as Error).name === 'AbortError') return undefined;
      console.error('could not share, downloading instead', err);
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return `Downloading ${file.name}.`;
}

function Review({ backup, plan, onCancel, onImport }: { backup: Backup; plan: MergePlan; onCancel: () => void; onImport: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Move to the summary, clear of the tab bar, so it's read out and in view.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, []);

  const { exportedAt } = backup.manifest;
  const nothing = isEmptyPlan(plan);
  const adds = [
    plan.addItems.length && count(plan.addItems.length, 'item'),
    plan.addOutfits.length && count(plan.addOutfits.length, 'saved outfit'),
    plan.addFeedback.length && count(plan.addFeedback.length, 'outfit vote'),
    plan.addPairs.length && count(plan.addPairs.length, 'never-pair rule'),
    plan.city && `your weather city (${plan.city.name})`,
  ].filter((x): x is string => !!x);
  const updates = [
    plan.updateItems.length && count(plan.updateItems.length, 'item'),
    plan.updateOutfits.length && count(plan.updateOutfits.length, 'saved outfit'),
  ].filter((x): x is string => !!x);

  return (
    <div ref={ref} className="import-review" role="group" aria-labelledby="review-title" tabIndex={-1}>
      <p id="review-title">
        <strong>{exportedAt ? `Backup from ${new Date(exportedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}` : 'Backup'}</strong>
      </p>
      {nothing && <p>Nothing new: everything in this backup is already in your closet.</p>}
      {adds.length > 0 && <p>Adds {join(adds)}.</p>}
      {updates.length > 0 && <p>Updates {join(updates)} edited more recently in the backup.</p>}
      {!nothing && <p className="muted small">Nothing is removed. Anything you deleted since this backup comes back.</p>}
      {backup.skipped > 0 && (
        <p className="muted small">{count(backup.skipped, 'entry', 'entries')} in the file couldn’t be read and will be left out.</p>
      )}
      <div className="row">
        <button type="button" className="button secondary" onClick={onCancel}>
          {nothing ? 'Close' : 'Cancel'}
        </button>
        {!nothing && (
          <button type="button" className="button primary" onClick={onImport}>
            Import
          </button>
        )}
      </div>
    </div>
  );
}

function Done({ result, plan }: { result: ImportResult; plan: MergePlan }) {
  const added = [
    result.added && count(result.added, 'item'),
    plan.addOutfits.length && count(plan.addOutfits.length, 'saved outfit'),
  ].filter((x): x is string => !!x);
  const parts = [added.length && `added ${join(added)}`, result.updated && `updated ${count(result.updated, 'item')}`].filter(
    (x): x is string => !!x,
  );
  return (
    <>
      <p>
        <strong>Import finished{parts.length ? `: ${parts.join(', ')}` : ''}.</strong>
      </p>
      {result.photosMissing > 0 && (
        <p className="muted small">{count(result.photosMissing, 'item')} came in without a photo, because it was missing or damaged in the file.</p>
      )}
    </>
  );
}
