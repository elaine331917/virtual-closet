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
import { db, type Item } from '../db';
import { href, itemHref } from '../router';
import { categories } from '../templates';
import ShapeIcon from '../templates/ShapeIcon';
import FilterSheet from './FilterSheet';

export default function Closet() {
  const [filters, setFiltersState] = useState<ClosetFilters>(loadFilters);
  const [sheetOpen, setSheetOpen] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
  const pillList = useRef<HTMLUListElement>(null);
  const items = useLiveQuery(() => db.items.orderBy('createdAt').reverse().toArray(), []);
  const shown = useMemo(() => (items ? applyFilters(items, filters) : undefined), [items, filters]);
  const count = (k: number) => (k === 1 ? '1 item' : `${k} items`);
  const picked = selectedCount(filters);

  const setFilters = (f: ClosetFilters) => {
    setFiltersState(f);
    saveFilters(f);
  };
  // The category chips show their own state, so the pills list only the other kinds.
  const pills = FILTER_KINDS.filter((k) => k !== 'category').flatMap((kind) =>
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
          <div className="chips" role="group" aria-label="Show categories">
            <button
              className="chip"
              aria-pressed={filters.category.length === 0}
              onClick={() => setFilters({ ...filters, category: [] })}
            >
              All
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                className="chip"
                aria-pressed={filters.category.includes(c.id)}
                onClick={() => setFilters(toggle(filters, 'category', c.id))}
              >
                {c.label}
              </button>
            ))}
          </div>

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

      <ul className="grid">
        {shown?.map((item) => (
          <ItemTile key={item.id} item={item} />
        ))}
      </ul>
    </>
  );
}

function ItemTile({ item }: { item: Item }) {
  return (
    <li>
      <a className="tile-link" href={itemHref(item.id)}>
        <div className="tile">
          {item.photoId != null ? (
            <PhotoImage photoId={item.photoId} />
          ) : item.shape ? (
            <ShapeIcon shape={item.shape} color={item.color ?? '#e6dfe3'} size={72} />
          ) : null}
        </div>
        <p className="tile-name">
          {item.color && <span className="dot" style={{ background: item.color }} aria-hidden="true" />}
          <span>{item.name}</span>
          {item.colorName && <span className="sr-only">, {item.colorName}</span>}
          <span className="sr-only">, edit</span>
        </p>
      </a>
    </li>
  );
}

function PhotoImage({ photoId }: { photoId: number }) {
  const photo = useLiveQuery(() => db.photos.get(photoId), [photoId]);
  const url = useMemo(() => (photo ? URL.createObjectURL(photo.thumb ?? photo.image) : null), [photo]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  return url ? <img src={url} alt="" /> : null;
}
