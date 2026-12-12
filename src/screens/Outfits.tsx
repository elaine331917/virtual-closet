import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, pairKey, type Feedback, type Item, type NeverPair, type Occasion, type Outfit, type Weather } from '../db';
import { aiEnabled } from '../ai';
import { href } from '../router';
import { OCCASIONS, WEATHERS } from '../tags';
import { presetColors } from '../templates';
import type { Request } from '../outfits/engine';
import { dealDeck, tally, type Card, type Dealt } from '../outfits/smart';
import Collage from '../outfits/Collage';
import Deck, { type DeckHandle } from '../outfits/Deck';
import Screen, { useTransitionDir } from '../Screen';
import WeatherAuto from '../outfits/WeatherAuto';

type Extra = { feedback?: Pick<Feedback, 'itemIds' | 'vote'>; never?: NeverPair };
type View = { kind: 'list' } | { kind: 'form' } | { kind: 'result'; req: Request } | { kind: 'saved'; id: string };

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const summary = (r: { occasion: Occasion; weather: Weather; colorPref?: string }) =>
  `${cap(r.occasion)} · ${cap(r.weather)} · ${r.colorPref ?? 'No color preference'}`;
const DAY = 24 * 60 * 60 * 1000;

/** Outfits tab: saved outfits, then Create new outfit → form → suggestion collage. */
export default function Outfits() {
  const [view, setView] = useState<View>({ kind: 'list' });
  // Remember the last choices so "back" from a suggestion keeps them.
  const [req, setReq] = useState<Request>({ occasion: 'casual', weather: 'mild' });
  // A weather chip tapped by hand wins over the forecast until you leave the form for the list.
  const wxTouched = useRef(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  const depth = { list: 0, form: 1, saved: 1, result: 2 }[view.kind];
  const dir = useTransitionDir(view.kind, depth);
  return (
    <Screen key={view.kind} dir={dir}>
      <OutfitView view={view} setView={setView} req={req} setReq={setReq} wxTouched={wxTouched} />
    </Screen>
  );
}

function OutfitView({
  view,
  setView,
  req,
  setReq,
  wxTouched,
}: {
  view: View;
  setView: (v: View) => void;
  req: Request;
  setReq: React.Dispatch<React.SetStateAction<Request>>;
  wxTouched: React.RefObject<boolean>;
}) {
  if (view.kind === 'form')
    return (
      <OutfitForm
        value={req}
        onChange={setReq}
        wxTouched={wxTouched}
        onBack={() => setView({ kind: 'list' })}
        onSubmit={() => setView({ kind: 'result', req })}
      />
    );
  if (view.kind === 'result') return <Suggestion req={view.req} onBack={() => setView({ kind: 'form' })} />;
  if (view.kind === 'saved') return <SavedOutfit id={view.id} onBack={() => setView({ kind: 'list' })} />;
  const create = () => {
    wxTouched.current = false;
    setView({ kind: 'form' });
  };
  return <OutfitList onCreate={create} onOpen={(id) => setView({ kind: 'saved', id })} />;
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
  wxTouched,
}: {
  value: Request;
  onChange: (update: (r: Request) => Request) => void;
  wxTouched: React.RefObject<boolean>;
  onBack: () => void;
  onSubmit: () => void;
}) {
  // Update from the latest values, so quick taps never undo each other.
  const set = (patch: Partial<Request>) => onChange((r) => ({ ...r, ...patch }));
  // The AI picks experiment's scoreboard: how AI cards and rule cards fare.
  const score = useLiveQuery(async () => tally(await db.feedback.toArray(), await db.outfits.toArray()), []);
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
            <button
              key={w}
              className="chip"
              role="radio"
              aria-checked={value.weather === w}
              onClick={() => {
                wxTouched.current = true;
                set({ weather: w });
              }}
            >
              {cap(w)}
            </button>
          ))}
        </div>
        <WeatherAuto
          onChip={(chip, fresh) => {
            // A newly picked city counts as choosing its weather; otherwise a tapped chip wins.
            if (fresh) wxTouched.current = false;
            if (!wxTouched.current) set({ weather: chip });
          }}
        />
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
      {score && <p className="muted small tally">{score}</p>}
    </>
  );
}

function Suggestion({ req, onBack }: { req: Request; onBack: () => void }) {
  const items = useLiveQuery(() => db.items.toArray(), []);
  const feedback = useLiveQuery(() => db.feedback.toArray(), []);
  const neverPair = useLiveQuery(() => db.neverPair.toArray(), []);
  const savedAll = useLiveQuery(() => db.outfits.toArray(), []);

  /** The dealt deck: the top outfits for this request, picked by Gemini or the rules. Swiping loops through it. */
  const [result, setResult] = useState<Dealt | null>(null);
  /** Waiting on Gemini: a loading card stands in for the deck. */
  const [loading, setLoading] = useState(false);
  /** Why the deck is rules only (offline, no passcode, AI failed). */
  const [note, setNote] = useState('');
  /** Gemini's last order, reused on re-deals so most 👎 cost no call. */
  const order = useRef<Card[] | null>(null);
  /** Bumps per deal, so a late answer for an older deal (or a closed screen) is ignored. */
  const dealId = useRef(0);
  const started = useRef(false);
  const [index, setIndex] = useState(0);
  /** Bumps each time a new deck is dealt, so every card change replays the reveal. */
  const [round, setRound] = useState(0);
  /** Per card in this deck: liked, and the saved outfit's id. */
  const [liked, setLiked] = useState<Set<number>>(new Set());
  const [savedIds, setSavedIds] = useState<Record<number, string>>({});
  const [pairing, setPairing] = useState<string[] | null>(null);
  const [status, setStatus] = useState('');
  const deck = useRef<DeckHandle>(null);
  const pending = useRef<(() => void) | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const picking = pairing !== null;
  // The picker opens below the collage: bring it into view once.
  useEffect(() => {
    if (picking) pickerRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [picking]);

  /**
   * Deal a fresh deck. Saved outfits are left out; `extra` adds a vote or rule not yet in the live queries.
   * `thrown` is the card a 👎 or never-pair rule just threw away: the last Gemini order is reused without it if it can be.
   */
  const deal = useCallback(
    (extra: Extra = {}, thrown?: string[]) => {
      if (!items || !feedback || !neverPair || !savedAll) return;
      const id = ++dealId.current;
      const out = dealDeck({
        items,
        req,
        votes: extra.feedback ? [...feedback, { ...extra.feedback, date: Date.now() }] : feedback,
        neverPair: extra.never ? [...neverPair, extra.never] : neverPair,
        recent: savedAll.filter((o) => o.savedAt > Date.now() - 14 * DAY).map((o) => o.itemIds),
        saved: savedAll.map((o) => o.itemIds),
        ai: aiEnabled(),
        previous: thrown && order.current ? { order: order.current, thrown } : null,
      });
      const show = (r: Dealt) => {
        if (id !== dealId.current) return;
        order.current = r.ok ? r.order : null;
        setLoading(false);
        setNote(r.ok ? r.note : '');
        setResult(r);
        setIndex(0);
        setRound((n) => n + 1);
        setLiked(new Set());
        setSavedIds({});
        setPairing(null);
      };
      if (out instanceof Promise) {
        setLoading(true);
        setPairing(null);
        void out.then(show);
      } else show(out);
    },
    [items, feedback, neverPair, savedAll, req],
  );

  // First deck once the closet has loaded.
  const ready = !!(items && feedback && neverPair && savedAll);
  useEffect(() => {
    if (ready && !started.current) {
      started.current = true;
      deal();
    }
  }, [ready, deal]);
  // Leaving the screen drops any answer still on its way.
  useEffect(
    () => () => {
      dealId.current++;
    },
    [],
  );

  const header = (
    <header className="screen-head">
      <Back label="New outfit" onClick={onBack} />
      <h1>Your outfits</h1>
      <span className="muted">{summary(req)}</span>
    </header>
  );

  if (!result && !loading) return header;
  if (result && !result.ok && !loading)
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

  const cards = result?.ok ? result.cards : [];
  /** The card on top, or none while Gemini is picking. */
  const s: Card | undefined = loading ? undefined : cards[index];
  const savedId = savedIds[index] ?? null;

  const nextCard = () => setIndex((i) => (i + 1) % cards.length);
  /** Throw the top card off, then run `then` (by default: the next card, looping back to the first). */
  function throwAway(dir: 1 | -1, then: () => void = nextCard) {
    pending.current = then;
    setPairing(null);
    if (deck.current) deck.current.throwCard(dir);
    else onThrown();
  }
  /** A card left the deck: by a button (which queued what comes next) or by a swipe (the next card). */
  function onThrown() {
    const then = pending.current ?? nextCard;
    pending.current = null;
    setPairing(null);
    then();
  }
  const outfitItems = s ? [...s.main, ...s.side] : [];

  async function rate(v: 1 | -1) {
    if (!s) return;
    await db.feedback.add({
      itemIds: s.itemIds,
      vote: v,
      occasion: req.occasion,
      weather: req.weather,
      date: Date.now(),
      pickedBy: s.pickedBy,
      ruleRank: s.ruleRank,
    } as Feedback);
    if (v === 1) {
      setLiked((l) => new Set(l).add(index));
      setStatus('Thanks. Outfits like this will come up more.');
    } else {
      // Re-rank with the dislike, so a better outfit can take its place.
      setStatus('Got it. Here are new picks.');
      throwAway(-1, () => deal({ feedback: { itemIds: s.itemIds, vote: -1 } }, s.itemIds));
    }
  }

  async function toggleSave() {
    if (!s) return;
    if (savedId) {
      await db.outfits.delete(savedId);
      setSavedIds(({ [index]: _, ...rest }) => rest);
      setStatus('Removed from saved outfits.');
    } else {
      const id = crypto.randomUUID();
      const now = Date.now();
      const outfit: Outfit = {
        id,
        updatedAt: now,
        savedAt: now,
        itemIds: s.itemIds,
        occasion: req.occasion,
        weather: req.weather,
        colorPref: req.colorPref,
        pickedBy: s.pickedBy,
        ruleRank: s.ruleRank,
      };
      await db.outfits.add(outfit);
      setSavedIds((m) => ({ ...m, [index]: id }));
      setStatus('Saved to Outfits.');
    }
  }

  async function neverPairThese(ids: string[]) {
    if (!s) return;
    const pair = pairKey(ids[0], ids[1]);
    await db.neverPair.put(pair);
    const names = ids.map((id) => outfitItems.find((i) => i.id === id)!.name);
    setStatus(`${names[0]} and ${names[1]} won’t be suggested together again.`);
    throwAway(1, () => deal({ never: pair }, s.itemIds));
  }

  return (
    <>
      {header}
      {s ? (
        <Deck ref={deck} cardKey={`${round}-${index}`} onThrown={onThrown} backs={Math.min(2, cards.length - 1)} locked={cards.length < 2}>
          <Collage items={outfitItems} />
        </Deck>
      ) : (
        <div className="deck" aria-hidden="true">
          <div className="card-back back-2" />
          <div className="card-back back-1" />
          <div className="card-loading">
            <span className="spinner" />
            Picking outfits…
          </div>
        </div>
      )}
      <div className="deck-count">
        {s && cards.length > 1 && (
          <span className="deck-dots" aria-hidden="true">
            {cards.map((_, i) => (
              <span key={i} className={i === index ? 'deck-dot on' : 'deck-dot'} />
            ))}
          </span>
        )}
        <span className="muted small">
          {!s ? '\u00a0' : cards.length > 1 ? `Outfit ${index + 1} of ${cards.length} · swipe for the next` : 'The only outfit for these choices'}
        </span>
      </div>
      {s?.why && (
        <p className="ai-why">
          <span className="ai-label">
            <span aria-hidden="true">✦</span> AI
          </span>{' '}
          {s.why}
        </p>
      )}
      {s && s.notes.length > 0 && <p className="why">{s.notes.join(' ')}</p>}
      {s && note && <p className="muted small">{note}</p>}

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
          <button className="icon-button" aria-label="Like this outfit" aria-pressed={liked.has(index)} onClick={() => rate(1)} disabled={!s || liked.has(index)}>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v11H4V10zM7 10l4-7a2 2 0 0 1 3 2l-1 4h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 17.6 21H7" /></svg>
          </button>
          <button className="icon-button" aria-label="Dislike this outfit and show another" onClick={() => rate(-1)} disabled={!s}>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 14V3h3v11zM17 14l-4 7a2 2 0 0 1-3-2l1-4H5a2 2 0 0 1-2-2.3l1.4-7A2 2 0 0 1 6.4 3H17" /></svg>
          </button>
          <button className="icon-button" aria-label="Never pair two of these items" onClick={() => setPairing([])} disabled={!s}>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17H7A5 5 0 0 1 7 7M15 7h2a5 5 0 0 1 4 8M8 12h3M3 3l18 18" /></svg>
          </button>
          <button className="button primary grow" aria-label="Next outfit" onClick={() => throwAway(1)} disabled={!s || cards.length < 2}>
            Next
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="stroke-icon"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>
        </div>
      )}

      <button className={savedId ? 'button secondary' : 'button primary'} aria-pressed={!!savedId} onClick={toggleSave} disabled={!s}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className={savedId ? 'stroke-icon filled' : 'stroke-icon'}><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" /></svg>
        {savedId ? 'Saved to Outfits' : 'Save outfit'}
      </button>
      <p className="sr-only" role="status">
        {loading ? 'Picking outfits…' : status}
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
