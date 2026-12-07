import { useEffect, useRef, useState } from 'react';
import { api, formatMoney } from '../../api';
import { useApi, invalidate } from '../../hooks/use-api';
import { Loading } from '../ui/Loading';
import { LocationPopover, TownChip } from '../places/LocationEditor';
import { useLocationPopover } from '../../hooks/use-location-popover';

/**
 * "Where was this?" (D446): the month's purchases whose description names no town. Each offers the
 * towns the household bought in around then, one tap each, and Search for a store, street or any
 * town, in the same popover as Transactions' Location (D474); or "Not a place" (online; never asked
 * again). Answers are saved and audited, and the map redraws with them.
 */

function Row({ r, onDone }) {
  const t = { id: r.id, merchant: r.merchant, description: r.description, place: null };
  const [around, setAround] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const search = useRef(null);
  const [open, place, openIt, close] = useLocationPopover(search);
  useEffect(() => {
    let cancelled = false;
    api.map.searchPlaces(r.id, '').then((x) => !cancelled && setAround(x.around ?? [])).catch(() => !cancelled && setAround([]));
    return () => { cancelled = true; };
  }, [r.id]);
  const save = async (p) => {
    setBusy(true);
    setError(null);
    try {
      await api.map.setPlace(r.id, p);
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <li className="rounded-xl border border-rule p-3">
      <div className="flex items-baseline gap-2 text-[13px]">
        <span className="min-w-0 flex-1 truncate text-ink" title={r.description}>{r.merchant}</span>
        <span className="text-ink tnum">{formatMoney(Math.abs(r.amount_cents))}</span>
      </div>
      <p className="truncate text-[12px] text-muted" title={r.description}>{new Date(`${r.posted_date}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · {r.description}</p>
      {/* The towns bought in around then, one tap each; Search for a store, street or any town (D474). */}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {around === null ? <span className="text-[12px] text-faint">Looking…</span>
          : around.map((tw) => <TownChip key={`${tw.city}|${tw.state}`} town={tw} disabled={busy} onPick={() => save({ how: 'town', city: tw.city, state: tw.state })} />)}
        <button ref={search} type="button" onClick={openIt} aria-haspopup="dialog" aria-expanded={open}
          className="rounded-full px-2.5 py-1 text-[12px] text-info hover:bg-info/10">Search…</button>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        {error ? <p role="alert" className="text-[12px] text-spend">{error}</p> : <span />}
        <button type="button" disabled={busy} onClick={() => save({ how: 'none' })} className="text-[12px] text-muted hover:text-ink">Not a place (online)</button>
      </div>
      {open && <LocationPopover t={t} place={place} onClose={close} triggerRef={search} onPlace={(_, p) => api.map.setPlace(r.id, p).then(onDone)} />}
    </li>
  );
}

export function Unplaced({ month, onClose }) {
  const req = useApi(`map-unplaced:${month}`, () => api.map.unplaced(month), { tags: ['map', 'transactions'] });
  const rows = req.data ?? [];
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[17px] font-semibold text-ink">Where was this?</h3>
        <button type="button" onClick={onClose} className="rounded-full px-3 py-1 text-[13px] text-info hover:bg-info/10">Done</button>
      </div>
      <p className="mt-1 text-[13px] text-muted">Purchases whose statement line names no town. Give it one to put it on the map.</p>
      {req.loading && rows.length === 0 && <Loading />}
      {!req.loading && rows.length === 0 && <p className="mt-4 text-[13px] text-muted">Every purchase this month has a town.</p>}
      <ul className="mt-3 max-h-[32rem] space-y-2 overflow-y-auto">
        {rows.map((r) => (
          <Row key={r.id} r={r} onDone={() => invalidate('map', 'transactions')} />
        ))}
      </ul>
    </div>
  );
}
