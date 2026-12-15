import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  applyFilters,
  emptyFilters,
  FILTER_KINDS,
  loadFilters,
  optionLabel,
  saveFilters,
  selectedCount,
  toggle,
  type ClosetFilters,
} from '../closetFilter';
import { groupRows } from '../closetRows';
import { db } from '../db';
import { href } from '../router';
import ClosetRow from './ClosetRow';
import FilterSheet from './FilterSheet';

// Which card is in front of each row, kept for this visit so it stays put after editing an item.
const FRONT_KEY = 'vc-closet-front';
function loadFront(): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem(FRONT_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export default function Closet() {
  const [filters, setFiltersState] = useState<ClosetFilters>(loadFilters);
  const [sheetOpen, setSheetOpen] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
  const pillList = useRef<HTMLUListElement>(null);
  const items = useLiveQuery(() => db.items.orderBy('createdAt').reverse().toArray(), []);
  const shown = useMemo(() => (items ? applyFilters(items, filters) : undefined), [items, filters]);
  const count = (k: number) => (k === 1 ? '1 item' : `${k} items`);
  const picked = selectedCount(filters);
  const rows = useMemo(() => (items && shown ? groupRows(items, shown, picked > 0) : []), [items, shown, picked]);
  const [front, setFrontState] = useState<Record<string, string>>(loadFront);
  const [openId, setOpenId] = useState<string | null>(null);

  const setFront = (rowId: string, itemId: string) => {
    const next = { ...front, [rowId]: itemId };
    setFrontState(next);
    sessionStorage.setItem(FRONT_KEY, JSON.stringify(next));
  };

  // A tap anywhere but a card closes the open name and Edit button.
  useEffect(() => {
    if (!openId) return;
    const close = (e: PointerEvent) => {
      if (!(e.target instanceof Element && e.target.closest('.rail-card'))) setOpenId(null);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [openId]);

  const setFilters = (f: ClosetFilters) => {
    setFiltersState(f);
    saveFilters(f);
  };
  const pills = FILTER_KINDS.flatMap((kind) =>
    filters[kind].map((value) => ({ kind, value, label: optionLabel(kind, value) })),
  );
  // Removing a pill takes its button away, so move focus to the next pill or the Filters button.
  const removePill = (index: number) => {
    const p = pills[index];
    setFilters(toggle(filters, p.kind, p.value));
    requestAnimationFrame(() => {
      const left = pillList.current?.querySelectorAll<HTMLButtonElement>('.pill');
      (left?.[Math.min(index, left.length - 1)] ?? filterButton.current)?.focus();
    });
  };

  return (
    <>
      <header className="screen-head">
        <h1>Closet</h1>
      </header>

      {items && items.length === 0 && (
        <div className="empty">
          <p>Your closet is empty.</p>
          <a className="button primary" href={href('add')}>
            Add your first item
          </a>
        </div>
      )}

      {items && items.length > 0 && (
        <>
          <div className="filter-bar">
            <button
              ref={filterButton}
              type="button"
              className="button secondary filter-button"
              aria-haspopup="dialog"
              onClick={() => setSheetOpen(true)}
            >
              <svg className="stroke-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 6h16M7 12h10M10 18h4" />
              </svg>
              Filters
              {picked > 0 && (
                <span className="badge">
                  <span className="sr-only">, </span>
                  {picked}
                  <span className="sr-only"> selected</span>
                </span>
              )}
            </button>
            <p className="muted" aria-live="polite">
              {count(shown!.length)}
            </p>
          </div>

          {pills.length > 0 && (
            <ul ref={pillList} className="pills" aria-label="Active filters">
              {pills.map((p, i) => (
                <li key={`${p.kind}:${p.value}`}>
                  <button
                    type="button"
                    className="pill"
                    aria-label={`Remove ${p.label} filter`}
                    onClick={() => removePill(i)}
                  >
                    {p.label}
                    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {shown!.length === 0 && (
            <div className="empty">
              <p>No items match these filters.</p>
              <button type="button" className="button secondary" onClick={() => setFilters(emptyFilters())}>
                Clear filters
              </button>
            </div>
          )}

          <FilterSheet
            open={sheetOpen}
            items={items}
            filters={filters}
            shownCount={shown!.length}
            onChange={setFilters}
            onClose={() => setSheetOpen(false)}
          />
        </>
      )}

      {shown && shown.length > 0 && (
        <div className="rail-rows">
          {rows.map((row) => (
            <ClosetRow
              key={row.id}
              row={row}
              frontId={front[row.id]}
              onFront={(id) => setFront(row.id, id)}
              openId={openId}
              onOpen={setOpenId}
            />
          ))}
        </div>
      )}
    </>
  );
}
