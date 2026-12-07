import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../../api';
import { Dropdown } from '../ui/Dropdown';
import { PopoverPanel } from '../ui/PopoverPanel';
import { STATES } from '../../lib/map/states';

/**
 * Setting where a purchase was (D474), shared by Transactions' Location and the Map's
 * "Where was this?". A popover beside the value (a bottom sheet on a phone), so the row it
 * belongs to never grows or jumps. Search first: with nothing typed, the merchant's own branches
 * nearest the purchase and, for a line that names no town, the towns the household bought in
 * around then; typing finds any store by name or street, and Census towns, offline. One click
 * saves. Below, the place typed by hand, Online, and back to the statement when it was set.
 */

/** One pickable line: a store (name, street · town, miles) or a town. */
function Pick({ active, onPick, title, sub, aside, id }) {
  return (
    <li id={id} role="option" aria-selected={active}>
      <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={onPick}
        className={`flex w-full items-baseline gap-2 rounded-lg px-2.5 py-1.5 text-left ${active ? 'bg-band' : 'hover:bg-band'}`}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] text-ink">{title}</span>
          {sub && <span className="block truncate text-[12px] text-muted">{sub}</span>}
        </span>
        {aside && <span className="shrink-0 text-[12px] text-faint tnum">{aside}</span>}
      </button>
    </li>
  );
}

/** A town to tap: the ones bought in around then (D474). */
export function TownChip({ town, onPick, disabled }) {
  return (
    <button type="button" disabled={disabled} onClick={onPick}
      className="rounded-full bg-band px-2.5 py-1 text-[12px] text-ink hover:bg-info/10 hover:text-info disabled:opacity-40">
      {town.city}, {town.state}
    </button>
  );
}

/** The editor itself: search, suggestions, typed by hand. `save(place)` saves and closes. */
export function LocationEditor({ t, save, busy, error, onClose }) {
  const p = t.place;
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  const [active, setActive] = useState(-1);
  const [address, setAddress] = useState(p?.address ?? '');
  const [city, setCity] = useState(p?.town ?? '');
  const [state, setState] = useState(p?.state && p.state.length === 2 ? p.state : '');
  const listId = useId();

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      api.map.searchPlaces(t.id, q.trim())
        .then((r) => { if (!cancelled) { setFound(r); setActive(-1); } })
        .catch(() => !cancelled && setFound({ stores: [], towns: [], around: [] }));
    }, q ? 150 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [t.id, q]);

  const picks = [
    ...(found?.stores ?? []).map((s) => ({
      key: `s:${s.name}|${s.address}|${s.city}`,
      title: s.name?.trim() || s.address, sub: [s.name?.trim() && s.address, s.city && `${s.city}, ${s.state}`].filter(Boolean).join(' · '),
      aside: s.miles != null ? `${s.miles} mi` : null,
      place: s.city && s.state ? { how: 'store', name: (s.name?.trim() || s.address).slice(0, 120), address: s.address, city: s.city, state: s.state, lat_e6: s.lat_e6, lng_e6: s.lng_e6 } : null,
    })),
    ...(found?.towns ?? []).map((tw) => ({ key: `t:${tw.city}|${tw.state}`, title: `${tw.city}, ${tw.state}`, sub: 'Town', place: { how: 'town', city: tw.city, state: tw.state } })),
  ].filter((x) => x.place);
  const heading = q ? null : found?.stores?.length ? `${found.merchant ?? 'Its'} near ${found.near}` : null;

  const keys = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, picks.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, -1)); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); save(picks[active].place); }
  };
  const field = 'h-9 min-w-0 rounded-lg bg-band px-3 text-[14px] text-ink outline-none placeholder:text-faint';
  return (
    <form className="flex flex-col gap-2 p-2 text-left" onKeyDown={(e) => e.key === 'Escape' && onClose()}
      onSubmit={(e) => { e.preventDefault(); if (city.trim() && state) save({ how: 'town', city: city.trim(), state, address: address.trim() || null }); }}>
      <div className="relative">
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={keys} placeholder="Search a store, street or town"
          aria-label="Search places" role="combobox" aria-expanded={picks.length > 0} aria-controls={listId} aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off" className={`${field} w-full pl-9`} />
      </div>
      {!q && found?.around?.length > 0 && (
        <div>
          <p className="px-1 pb-1 text-[12px] text-muted">Where you shopped around then</p>
          <div className="flex flex-wrap gap-1.5">
            {found.around.map((tw) => <TownChip key={`${tw.city}|${tw.state}`} town={tw} disabled={busy} onPick={() => save({ how: 'town', city: tw.city, state: tw.state })} />)}
          </div>
        </div>
      )}
      {heading && <p className="px-1 text-[12px] text-muted">{heading}</p>}
      {found === null ? <p className="px-1 text-[12px] text-faint">Looking…</p> : picks.length > 0 ? (
        <ul id={listId} role="listbox" aria-label="Places" className="max-h-56 overflow-y-auto">
          {picks.map((x, i) => <Pick key={x.key} id={`${listId}-${i}`} active={i === active} onPick={() => save(x.place)} title={x.title} sub={x.sub} aside={x.aside} />)}
        </ul>
      ) : q.trim().length >= 2 && <p className="px-1 text-[12px] text-faint">Nothing found offline. Type it below.</p>}
      <p className="mt-1 border-t border-rule px-1 pt-2 text-[12px] text-muted">Or type it</p>
      <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street address (optional)" aria-label="Street address" autoComplete="off" className={field} />
      <div className="flex flex-wrap gap-2">
        <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Town" aria-label="Town" autoComplete="off" className={`${field} min-w-[8rem] flex-1`} />
        <div className="w-32 grow"><Dropdown value={state} onChange={setState} options={STATES} placeholder="State" aria-label="State" /></div>
      </div>
      {error && <p role="alert" className="text-[12px] text-spend">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2 text-[13px]">
        <button type="button" disabled={busy} onClick={() => save({ how: 'none' })} className="rounded-md px-2 py-1 text-muted hover:bg-band hover:text-ink">Online</button>
        {p?.edited && <button type="button" disabled={busy} onClick={() => save({ how: 'clear' })} className="rounded-md px-2 py-1 text-muted hover:bg-band hover:text-ink">Use the statement</button>}
        <span className="mr-auto" />
        <button type="button" onClick={onClose} className="rounded-md px-2 py-1 text-muted hover:bg-band hover:text-ink">Cancel</button>
        <button type="submit" disabled={busy || !city.trim() || !state} className="h-8 rounded-lg bg-info px-3 font-medium text-white disabled:opacity-40">Save</button>
      </div>
    </form>
  );
}

/**
 * The editor in a popover hung from its trigger (a bottom sheet on a phone), mounted only while
 * open. `place` comes from usePlacement in the opener, measured from the click (as the Dropdown
 * does). A click outside closes it; clicks in the State menu (its own panel) don't.
 * `onPlace(t, place)` saves.
 */
export function LocationPopover({ t, place, onClose, triggerRef, onPlace }) {
  const panel = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    const outside = (e) => {
      if (triggerRef.current?.contains(e.target) || e.target.closest?.('.dropdown-panel')) return;
      onClose();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [onClose, triggerRef]);
  const save = async (p) => {
    setBusy(true);
    setError(null);
    try {
      await onPlace(t, p);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <PopoverPanel place={place} panelRef={panel} role="dialog" aria-label="Location" className={`apple-pane ${place?.sheet ? '' : 'w-[400px]'}`}>
      <div className="flex items-baseline gap-2 px-3 pt-2.5">
        <h3 className="text-[15px] font-semibold text-ink">Location</h3>
        <span className="min-w-0 flex-1 truncate text-[12px] text-muted" title={t.description}>{t.merchant ?? t.description}</span>
      </div>
      <div className="min-h-0 overflow-y-auto">
        <LocationEditor t={t} save={save} busy={busy} error={error} onClose={onClose} />
      </div>
    </PopoverPanel>
  );
}
