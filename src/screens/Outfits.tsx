import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, pairKey, type Feedback, type Item, type NeverPair, type Occasion, type Outfit, type Weather } from '../db';
import { href } from '../router';
import { OCCASIONS } from '../tags';
import { presetColors } from '../templates';
import { suggest, type Request, type Result } from '../outfits/engine';
import Collage from '../outfits/Collage';
import Deck, { type DeckHandle } from '../outfits/Deck';
import Screen, { useTransitionDir } from '../Screen';

type Extra = { feedback?: Pick<Feedback, 'itemIds' | 'vote'>; never?: NeverPair };
type View = { kind: 'list' } | { kind: 'form' } | { kind: 'result'; req: Request } | { kind: 'saved'; id: string };

const WEATHERS: Weather[] = ['hot', 'mild', 'cold', 'rain'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const summary = (r: { occasion: Occasion; weather: Weather; colorPref?: string }) =>
  `${cap(r.occasion)} · ${cap(r.weather)} · ${r.colorPref ?? 'No color preference'}`;
const DAY = 24 * 60 * 60 * 1000;

/** Outfits tab: saved outfits, then Create new outfit → form → suggestion collage. */
export default function Outfits() {
  const [view, setView] = useState<View>({ kind: 'list' });
  // Remember the last choices so "back" from a suggestion keeps them.
  const [req, setReq] = useState<Request>({ occasion: 'casual', weather: 'mild' });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  const depth = { list: 0, form: 1, saved: 1, result: 2 }[view.kind];
  const dir = useTransitionDir(view.kind, depth);
  return (
    <Screen key={view.kind} dir={dir}>
      <OutfitView view={view} setView={setView} req={req} setReq={setReq} />
    </Screen>
  );
}

function OutfitView({
  view,
  setView,
  req,
  setReq,
}: {
  view: View;
  setView: (v: View) => void;
  req: Request;
  setReq: React.Dispatch<React.SetStateAction<Request>>;
}) {
  if (view.kind === 'form')
    return (
      <OutfitForm
        value={req}
        onChange={setReq}
        onBack={() => setView({ kind: 'list' })}
        onSubmit={() => setView({ kind: 'result', req })}
      />
    );
  if (view.kind === 'result') return <Suggestion req={view.req} onBack={() => setView({ kind: 'form' })} />;
  if (view.kind === 'saved') return <SavedOutfit id={view.id} onBack={() => setView({ kind: 'list' })} />;
  return <OutfitList onCreate={() => setView({ kind: 'form' })} onOpen={(id) => setView({ kind: 'saved', id })} />;
}

function Back({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="back" onClick={onClick}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      {label}
    </button>
  );
}

function useItemsById() {
  const items = useLiveQuery(() => db.items.toArray(), []);
  return items && new Map(items.map((i) => [i.id, i]));
}

function OutfitList({ onCreate, onOpen }: { onCreate: () => void; onOpen: (id: string) => void }) {
  const outfits = useLiveQuery(() => db.outfits.orderBy('savedAt').reverse().toArray(), []);
  const byId = useItemsById();

  return (
    <>
      <header className="screen-head">
        <h1>Outfits</h1>
      </header>
      <button className="button primary" onClick={onCreate}>
        Create new outfit
      </button>
      <h2 className="section-title">Saved outfits</h2>
      {outfits && outfits.length === 0 && (
        <p className="placeholder">No saved outfits yet. Create one, then tap Save outfit to keep it here.</p>
      )}
      {byId && outfits && outfits.length > 0 && (
        <ul className="outfit-list">
          {outfits.map((o) => {
            const items = o.itemIds.map((id) => byId.get(id)).filter((i): i is Item => !!i);
            return (
              <li key={o.id}>
                <button className="outfit-card" onClick={() => onOpen(o.id)}>
                  <Collage items={items} compact />
                  <span className="outfit-card-text">
                    <strong>
                      {cap(o.occasion)} · {cap(o.weather)}
                    </strong>
                    <span className="muted small">{new Date(o.savedAt).toLocaleDateString()}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function OutfitForm({
  value,
  onChange,
  onBack,
  onSubmit,
}: {
  value: Request;
  onChange: (update: (r: Request) => Request) => void;
  onBack: () => void;
  onSubmit: () => void;
}) {
  // Update from the latest values, so quick taps never undo each other.
  const set = (patch: Partial<Request>) => onChange((r) => ({ ...r, ...patch }));
  return (
    <>
      <header className="screen-head">
        <Back label="Outfits" onClick={onBack} />
        <h1>New outfit</h1>
      </header>

      <section className="field">
        <h2 className="step" id="occ-pick">
          Occasion
        </h2>
        <div className="wrap-chips" role="radiogroup" aria-labelledby="occ-pick">
          {OCCASIONS.map((o) => (
            <button key={o} className="chip" role="radio" aria-checked={value.occasion === o} onClick={() => set({ occasion: o })}>
              {cap(o)}
            </button>
          ))}
        </div>
      </section>

      <section className="field">
        <h2 className="step" id="wx-pick">
          Weather
        </h2>
        <div className="wrap-chips" role="radiogroup" aria-labelledby="wx-pick">
          {WEATHERS.map((w) => (
            <button key={w} className="chip" role="radio" aria-checked={value.weather === w} onClick={() => set({ weather: w })}>
              {cap(w)}
            </button>
          ))}
        </div>
      </section>

      <section className="field">
        <h2 className="step" id="col-pick">
          Color preference: <span className="muted-inline">{value.colorPref ?? 'No preference'}</span>
        </h2>
        <div role="radiogroup" aria-labelledby="col-pick" className="stack tight">
          <button className="chip self-start" role="radio" aria-checked={!value.colorPref} onClick={() => set({ colorPref: undefined })}>
            No preference
          </button>
          <div className="swatches">
            {presetColors.map((c) => (
              <button
                key={c.name}
                className="swatch"
                role="radio"
                aria-label={c.name}
                aria-checked={value.colorPref === c.name}
                style={{ background: c.hex }}
                onClick={() => set({ colorPref: c.name })}
              />
            ))}
          </div>
        </div>
      </section>

      <button className="button primary" onClick={onSubmit}>
        Suggest outfit
      </button>
    </>
  );
}

function Suggestion({ req, onBack }: { req: Request; onBack: () => void }) {
  const items = useLiveQuery(() => db.items.toArray(), []);
  const feedback = useLiveQuery(() => db.feedback.toArray(), []);
  const neverPair = useLiveQuery(() => db.neverPair.toArray(), []);
  const savedRecent = useLiveQuery(() => db.outfits.where('savedAt').above(Date.now() - 14 * DAY).toArray(), []);

  const [result, setResult] = useState<Result | null>(null);
  const [vote, setVote] = useState<1 | -1 | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [pairing, setPairing] = useState<string[] | null>(null);
  const [status, setStatus] = useState('');
  const session = useRef<string[][]>([]);
  const deck = useRef<DeckHandle>(null);
  const pending = useRef<Extra>({});
  const [dealt, setDealt] = useState(0);
  const pickerRef = useRef<HTMLDivElement>(null);
  const picking = pairing !== null;
  // The picker opens below the collage: bring it into view once.
  useEffect(() => {
    if (picking) pickerRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [picking]);

  const next = useCallback(
    (extra: Extra = {}) => {
      if (!items || !feedback || !neverPair || !savedRecent) return;
      const r = suggest(items, req, {
        feedback: extra.feedback ? [...feedback, extra.feedback] : feedback,
        neverPair: extra.never ? [...neverPair, extra.never] : neverPair,
        recent: [...session.current, ...savedRecent.map((o) => o.itemIds)],
      });
      if (r.ok) session.current = [...session.current.slice(-9), r.suggestion.itemIds];
      setResult(r);
      setDealt((d) => d + 1);
      setVote(null);
      setSavedId(null);
      setPairing(null);
    },
    [items, feedback, neverPair, savedRecent, req],
  );

  // First suggestion once the closet has loaded.
  const ready = !!(items && feedback && neverPair && savedRecent);
  useEffect(() => {
    if (ready && !result) next();
  }, [ready, result, next]);

  const header = (
    <header className="screen-head">
      <Back label="New outfit" onClick={onBack} />
      <h1>Your outfit</h1>
      <span className="muted">{summary(req)}</span>
    </header>
  );

  if (!result) return header;
  if (!result.ok)
    return (
      <>
        {header}
        <div className="empty">
          <p>{result.message}</p>
          <a className="button primary" href={href('add')}>
            Add items
          </a>
        </div>
      </>
    );

  const s = result.suggestion;

  /** Throw the card off the deck, then deal the next suggestion. */
  function throwAway(dir: 1 | -1, extra: Extra = {}) {
    pending.current = extra;
    if (deck.current) deck.current.throwCard(dir);
    else next(extra);
  }
  function onThrown() {
    const extra = pending.current;
    pending.current = {};
    next(extra);
  }
  const outfitItems = [...s.main, ...s.side];

  async function rate(v: 1 | -1) {
    await db.feedback.add({ itemIds: s.itemIds, vote: v, occasion: req.occasion, weather: req.weather, date: Date.now() } as Feedback);
    if (v === 1) {
      setVote(1);
      setStatus('Thanks. Outfits like this will come up more.');
    } else {
      setStatus('Got it. Here’s a different one.');
      throwAway(-1, { feedback: { itemIds: s.itemIds, vote: -1 } });
    }
  }

  async function toggleSave() {
    if (savedId) {
      await db.outfits.delete(savedId);
      setSavedId(null);
      setStatus('Removed from saved outfits.');
    } else {
      const id = crypto.randomUUID();
      const now = Date.now();
      const outfit: Outfit = { id, updatedAt: now, savedAt: now, itemIds: s.itemIds, occasion: req.occasion, weather: req.weather, colorPref: req.colorPref };
      await db.outfits.add(outfit);
      setSavedId(id);
      setStatus('Saved to Outfits.');
    }
  }

  async function neverPairThese(ids: string[]) {
    const pair = pairKey(ids[0], ids[1]);
    await db.neverPair.put(pair);
    const names = ids.map((id) => outfitItems.find((i) => i.id === id)!.name);
    setStatus(`${names[0]} and ${names[1]} won’t be suggested together again.`);
    throwAway(1, { never: pair });
  }

  return (
    <>
      {header}
      <Deck ref={deck} cardKey={dealt} onThrown={onThrown}>
        <Collage items={outfitItems} />
      </Deck>
      <p className="muted small swipe-hint" aria-hidden="true">
        Swipe the card for another outfit
      </p>
      {s.notes.length > 0 && <p className="why">{s.notes.join(' ')}</p>}

      {pairing ? (
        <div className="pair-picker" role="group" aria-labelledby="pair-label" ref={pickerRef}>
          <p id="pair-label" className="step">
            Pick the two items that should never be worn together
          </p>
          <div className="wrap-chips">
            {outfitItems.map((i) => {
              const on = pairing.includes(i.id);
              return (
                <button
                  key={i.id}
                  className="chip"
                  aria-pressed={on}
                  disabled={!on && pairing.length >= 2}
                  onClick={() =>
                    setPairing((p) => (!p ? p : p.includes(i.id) ? p.filter((x) => x !== i.id) : p.length < 2 ? [...p, i.id] : p))
                  }
                >
                  {i.name}
                </button>
              );
            })}
          </div>
          <div className="row">
            <button className="button secondary grow" onClick={() => setPairing(null)}>
              Cancel
            </button>
            <button className="button primary grow" disabled={pairing.length !== 2} onClick={() => neverPairThese(pairing)}>
              Never pair these
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button className="icon-button" aria-label="Like this outfit" aria-pressed={vote === 1} onClick={() => rate(1)} disabled={vote === 1}>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v11H4V10zM7 10l4-7a2 2 0 0 1 3 2l-1 4h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 17.6 21H7" /></svg>
          </button>
          <button className="icon-button" aria-label="Dislike this outfit and show another" onClick={() => rate(-1)}>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 14V3h3v11zM17 14l-4 7a2 2 0 0 1-3-2l1-4H5a2 2 0 0 1-2-2.3l1.4-7A2 2 0 0 1 6.4 3H17" /></svg>
          </button>
          <button className="icon-button" aria-label="Never pair two of these items" onClick={() => setPairing([])}>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17H7A5 5 0 0 1 7 7M15 7h2a5 5 0 0 1 4 8M8 12h3M3 3l18 18" /></svg>
          </button>
          <button className="button primary grow" onClick={() => throwAway(1)}>
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="stroke-icon"><path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" /></svg>
            Shuffle
          </button>
        </div>
      )}

      <button className={savedId ? 'button secondary' : 'button primary'} aria-pressed={!!savedId} onClick={toggleSave}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className={savedId ? 'stroke-icon filled' : 'stroke-icon'}><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" /></svg>
        {savedId ? 'Saved to Outfits' : 'Save outfit'}
      </button>
      <p className="sr-only" role="status">
        {status}
      </p>
    </>
  );
}

function SavedOutfit({ id, onBack }: { id: string; onBack: () => void }) {
  const outfit = useLiveQuery(() => db.outfits.get(id).then((o) => o ?? null), [id]);
  const byId = useItemsById();
  const [confirming, setConfirming] = useState(false);

  async function remove() {
    await db.outfits.delete(id);
    onBack();
  }

  const items = outfit && byId ? outfit.itemIds.map((i) => byId.get(i)).filter((i): i is Item => !!i) : [];
  const missing = outfit ? outfit.itemIds.length - items.length : 0;

  return (
    <>
      <header className="screen-head">
        <Back label="Outfits" onClick={onBack} />
        <h1>Saved outfit</h1>
        {outfit && <span className="muted">{summary(outfit)}</span>}
      </header>
      {outfit === null && <p className="placeholder">This outfit was deleted.</p>}
      {outfit && byId && (
        <>
          <Collage items={items} />
          <p className="why">
            Saved {new Date(outfit.savedAt).toLocaleDateString()}.
            {missing > 0 && ` ${missing === 1 ? 'One item was' : `${missing} items were`} deleted from your closet since.`}
          </p>
          {confirming ? (
            <div className="confirm" role="alertdialog" aria-labelledby="del-outfit">
              <p id="del-outfit">Delete this saved outfit? The clothes stay in your closet.</p>
              <div className="row">
                <button className="button secondary grow" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
                <button className="button danger" onClick={remove} autoFocus>
                  Delete
                </button>
              </div>
            </div>
          ) : (
            <button className="button danger-outline" onClick={() => setConfirming(true)}>
              Delete outfit
            </button>
          )}
        </>
      )}
    </>
  );
}
