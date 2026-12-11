import { useEffect, useRef } from 'react';
import { emptyFilters, filterOptions, toggle, type ClosetFilters } from '../closetFilter';
import type { Item } from '../db';

interface Props {
  open: boolean;
  items: Item[];
  filters: ClosetFilters;
  shownCount: number;
  onChange: (f: ClosetFilters) => void;
  onClose: () => void;
}

/** A bottom sheet with every kind of tag. The closet grid updates as you tap. */
export default function FilterSheet({ open, items, filters, shownCount, onChange, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const groups = filterOptions(items, filters);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="filters-title"
      onClose={onClose}
      // A tap on the backdrop lands on the dialog itself, outside .sheet-body.
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="sheet-body">
        <div className="sheet-head">
          <h2 id="filters-title">Filters</h2>
          <button type="button" className="icon-button" aria-label="Close filters" onClick={onClose}>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <p className="muted small">Pick several tags of a kind to see items with any of them.</p>

        <div className="sheet-scroll">
          {groups
            .filter((g) => g.options.length > 0)
            .map((g) => (
              <section key={g.kind} className="field">
                <h3 className="step" id={`filter-${g.kind}`}>
                  {g.label}
                </h3>
                <div className="wrap-chips" role="group" aria-labelledby={`filter-${g.kind}`}>
                  {g.options.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      className="chip filter-chip"
                      aria-pressed={filters[g.kind].includes(o.value)}
                      onClick={() => onChange(toggle(filters, g.kind, o.value))}
                    >
                      {o.swatch && (
                        <span
                          className={o.swatch === 'custom' ? 'dot custom' : 'dot'}
                          style={o.swatch === 'custom' ? undefined : { background: o.swatch }}
                          aria-hidden="true"
                        />
                      )}
                      {o.label}
                      <span className="chip-count">
                        <span className="sr-only">, </span>
                        {o.count}
                        <span className="sr-only"> {o.count === 1 ? 'item' : 'items'}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
        </div>

        <div className="row sheet-foot">
          <button type="button" className="button secondary" onClick={() => onChange(emptyFilters())}>
            Clear all
          </button>
          <button type="button" className="button primary" onClick={onClose}>
            Show {shownCount === 1 ? '1 item' : `${shownCount} items`}
          </button>
        </div>
      </div>
    </dialog>
  );
}
