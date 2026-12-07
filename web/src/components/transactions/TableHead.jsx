import { useEffect, useRef } from 'react';
import { Dropdown } from '../ui/Dropdown';
import { FIRST_DIR, nextSort, sortLabel } from '../../lib/transactions/table-sort';

/**
 * The Transactions table's headers (D440), shared by every design: a header
 * sorts the whole list (the API orders it, so paging stays right), and
 * Category, Type, Account and Person carry a filter that is the same filter
 * as the picker above the table, so the two always agree.
 */

function Arrow({ dir, active }) {
  return (
    <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"
      className={`shrink-0 transition-[opacity,transform] duration-150 ${active ? 'opacity-100' : 'opacity-0 group-hover:opacity-50'} ${dir === 'asc' ? 'rotate-180' : ''}`}>
      <path d="M5 8.5V1.5M2 5.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const FUNNEL = (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.5 3h11l-4.2 5.2v4.3l-2.6 1.2V8.2Z" />
  </svg>
);

/**
 * One header: its label sorts, its funnel filters.
 *   filter  { value: [], onChange, options, label } or null
 */
export function HeadCell({ label, sortKey, sort, onSort, filter = null, align = 'left' }) {
  const active = sort.key === sortKey;
  const set = filter && filter.value.length > 0;
  return (
    <span className={`flex min-w-0 items-center gap-0.5 ${align === 'right' ? 'justify-end' : ''}`}>
      <button
        type="button"
        onClick={() => onSort(nextSort(sort, sortKey))}
        title={active ? `Sorted ${sortLabel(sort).split(': ')[1]}. Click to reverse.` : `Sort by ${label.toLowerCase()}`}
        className={`hit group -mx-1 inline-flex min-w-0 items-center gap-1 rounded px-1 py-0.5 transition-colors hover:text-ink ${active ? 'text-ink' : ''} ${align === 'right' ? 'flex-row-reverse' : ''}`}
      >
        <span className="truncate">{label}</span>
        <Arrow dir={active ? sort.dir : FIRST_DIR[sortKey] ?? 'asc'} active={active} />
      </button>
      {filter && (
        <Dropdown
          multiple
          trigger={<>{FUNNEL}{set && <span className="tnum text-[10px] font-semibold leading-none">{filter.value.length}</span>}</>}
          value={filter.value}
          onChange={filter.onChange}
          options={filter.options}
          columns={filter.columns}
          recentKey={filter.recentKey}
          aria-label={`Filter by ${label.toLowerCase()}`}
          data-set={set || undefined}
          title={set ? `Filtered: ${filter.value.length}` : `Filter by ${label.toLowerCase()}`}
          className={`inline-flex h-5 shrink-0 items-center gap-0.5 rounded px-1 transition-colors hover:bg-band hover:text-ink data-[open]:bg-band data-[open]:text-ink ${set ? 'text-info' : 'text-faint'}`}
        />
      )}
    </span>
  );
}

/** Select every row on this page; part-ticked when some are. */
export function SelectAll({ rows, selected, onChange }) {
  const ref = useRef(null);
  const ids = rows.map((r) => r.id);
  const count = ids.filter((id) => selected.has(id)).length;
  const all = count > 0 && count === ids.length;
  useEffect(() => { if (ref.current) ref.current.indeterminate = count > 0 && !all; }, [count, all]);
  // The label round the box is the bigger target (D462): a 16px box is hard to hit.
  return (
    <label className="hit inline-flex cursor-pointer align-middle">
      <input
        ref={ref}
        type="checkbox"
        checked={all}
        onChange={() => onChange(all ? new Set() : new Set(ids))}
        aria-label={all ? 'Unselect all on this page' : 'Select all on this page'}
        className="size-4 cursor-pointer accent-[var(--color-info)]"
      />
    </label>
  );
}

/** One row's tick. Its click stays on the box: it never opens the row. */
export function SelectRow({ id, selected, onChange, label }) {
  return (
    <label className="hit inline-flex cursor-pointer align-middle" onClick={(e) => e.stopPropagation()}>
    <input
      type="checkbox"
      checked={selected.has(id)}
      onClick={(e) => e.stopPropagation()}
      // Space ticks the box, not the row it sits in (Glass opens a row on Enter or Space); Esc still reaches the page.
      onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') e.stopPropagation(); }}
      onChange={() => { const n = new Set(selected); n.has(id) ? n.delete(id) : n.add(id); onChange(n); }}
      aria-label={`Select ${label}`}
      className="size-4 cursor-pointer accent-[var(--color-info)]"
    />
    </label>
  );
}
