import { useEffect } from 'react';
import { formatMoney } from '../../api';
import { Dropdown } from '../ui/Dropdown';
import { TXN_TYPE_CHOICES, categoryChoices } from '../../lib/categories/dropdown-choices';

/**
 * What the ticked rows add up to, and one edit for all of them (D440):
 * a category or a type. Each row is saved as its own audited edit, and one
 * Undo puts every row back as it was. Floats at the bottom while any row is
 * ticked; Esc lets go of the selection.
 */
export function BulkBar({ rows, categories, busy, onSetCategory, onSetType, onClear }) {
  useEffect(() => {
    if (rows.length === 0) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.target.closest?.('input:not([type="checkbox"]), textarea, [role="listbox"], .dropdown-panel')) return;
      onClear();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [rows.length, onClear]);

  if (rows.length === 0) return null;
  const out = rows.reduce((s, r) => s + Math.min(r.amount_cents, 0), 0);
  const inn = rows.reduce((s, r) => s + Math.max(r.amount_cents, 0), 0);
  // 'none' rather than '': a blank value would read as already picked, not as the placeholder.
  const categoryOptions = [{ value: 'none', label: 'No category' }, ...categoryChoices(categories)];

  return (
    <>
    {/* Room under the page while the bar floats, so it never covers the pager or the last row. */}
    <div className="h-20" aria-hidden="true" />
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-4" role="region" aria-label="Selected transactions">
      <div className="bulk-bar pointer-events-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-rule bg-raised px-4 py-2.5 text-sm shadow-[0_12px_32px_-12px_rgb(0_0_0/0.35)]">
        <span className="whitespace-nowrap text-ink">
          <span className="font-semibold tnum">{rows.length}</span> selected
          {out !== 0 && <> · Out <span className="tnum">{formatMoney(out)}</span></>}
          {inn !== 0 && <> · In <span className="tnum text-earn">{formatMoney(inn, { showSign: true })}</span></>}
        </span>
        <span className="flex items-center gap-2">
          <Dropdown value={undefined} onChange={(v) => onSetCategory(v === 'none' ? null : Number(v))} options={categoryOptions} recentKey="category"
            placeholder={busy ? 'Saving…' : 'Set category'} aria-label="Set category for the selected rows" pager="round" />
          <Dropdown value={undefined} onChange={onSetType} options={TXN_TYPE_CHOICES}
            placeholder="Set type" aria-label="Set type for the selected rows" pager="round" />
          <button type="button" onClick={onClear} className="rounded-full px-3 py-1.5 text-muted transition-colors hover:bg-band hover:text-ink">
            Clear
          </button>
        </span>
      </div>
    </div>
    </>
  );
}
