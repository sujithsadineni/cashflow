import { useRef } from 'react';
import { LocationPopover } from '../places/LocationEditor';
import { useLocationPopover } from '../../hooks/use-location-popover';
import { Dropdown } from '../ui/Dropdown';
import { personChoices } from '../../lib/categories/dropdown-choices';

/**
 * Two edits on an opened row (D448), in Glass and Classic alike.
 *
 * Location: where it was, as Transactions shows it under the name, with its street and how sure (D473);
 * set by searching stores and towns offline, typed by hand, or put back to the statement (D474). Read from the statement line
 * until someone says otherwise; a town (from the Census list) or Online is kept and wins everywhere
 * the place is used: the row, the Where filter, the Map.
 *
 * Person: who spent it, anyone in the household, whoever's card it was on. Every "by person"
 * figure follows (Overview, the Person filter, People, the Map).
 */

export function PlaceField({ t, onPlace, className = '' }) {
  const button = useRef(null);
  const [open, place, openIt, close] = useLocationPopover(button);
  const p = t.place;
  // The street first, then the town, then how sure (D473): "100 Main St" / "Mapleton, GA" / "95% · store's phone on the statement".
  const town = p ? (p.town ? (p.state ? `${p.town}, ${p.state === 'IN' ? 'India' : p.state}` : p.town) : p.title ?? p.label) : null;
  return (
    <>
      <button ref={button} type="button" onClick={openIt} title={p?.why ? `${p.sure}% sure: ${p.why}` : undefined} aria-haspopup="dialog" aria-expanded={open}
        className={`inline-flex min-w-0 items-start gap-1 rounded-md px-1 py-0.5 hover:bg-band ${open ? 'bg-band' : ''} ${className}`}>
        <span className="flex min-w-0 flex-col">
          {p?.address && <span className="truncate text-info">{p.address}</span>}
          <span className="truncate text-info">{town ?? 'Add a place'}</span>
          {p?.sure != null && <span className="truncate text-[12px] text-muted tnum">{p.sure}% sure · {p.why}</span>}
        </span>
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" className="mt-1 shrink-0 text-faint"><path d="M11 2.5l2.5 2.5L6 12.5H3.5V10z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
      </button>
      {open && <LocationPopover t={t} place={place} onClose={close} triggerRef={button} onPlace={onPlace} />}
    </>
  );
}

export function PersonField({ t, people, onReassign, className = '' }) {
  return (
    <Dropdown value={String(t.person_id ?? '')} onChange={(v) => v && Number(v) !== t.person_id && onReassign(t, Number(v))}
      options={personChoices(people ?? [])} aria-label="Person" className={className} />
  );
}
