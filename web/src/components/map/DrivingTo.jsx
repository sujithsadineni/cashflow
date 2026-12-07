import { api } from '../../api';
import { useApi, invalidate } from '../../hooks/use-api';
import { useNotify } from '../../hooks/use-notify';
import { Dropdown } from '../ui/Dropdown';
import { unproject } from '../../lib/map/geo';

// How a stop's store was found: these are certain; by name alone it's a guess among a chain (D454).
const SURE = new Set(['address', 'phone', 'picked']);

/**
 * "Driving to Domino's ▾" beside the day on the map (D466): where the followed car is heading. The
 * menu lists that merchant's locations within 50 miles of where the car set out, nearest first;
 * picking one moves the stop there (every purchase in it), for the Map and Transactions alike.
 * A stop found by name alone, or only by its town, says "not sure".
 */
export function DrivingTo({ leg, visited }) {
  const notify = useNotify();
  const stop = leg?.stops[visited] ?? null;
  const txn = stop?.txn_ids?.[0] ?? null;
  // Near where the car set out (home, mostly): a played leg's start is a projected point.
  const ll = leg?.start ? unproject(leg.start) : null;
  const from = ll ? { lng_e6: Math.round(ll[0] * 1e6), lat_e6: Math.round(ll[1] * 1e6) } : stop;
  const list = useApi(txn ? `map-stores:${txn}` : null, () => api.map.stores(txn, from), { tags: ['map'] });
  if (!leg) return null;
  if (!stop) return <Chip>Heading home</Chip>;

  const name = stop.store?.name ?? stop.merchants?.[0] ?? stop.city;
  const sure = SURE.has(stop.store?.how);
  const stores = list.data?.stores ?? [];
  const at = stores.findIndex((s) => s.lat_e6 === stop.lat_e6 && s.lng_e6 === stop.lng_e6);
  const pick = async (i) => {
    const s = stores[Number(i)];
    if (!s) return;
    const place = { how: 'store', name: s.name, address: s.address, city: s.city, state: s.state, lat_e6: s.lat_e6, lng_e6: s.lng_e6 };
    for (const id of stop.txn_ids) await api.map.setPlace(id, place);
    notify(`${name} → ${s.address ?? s.city}`, { name: 'txn.place', duration: 5000 });
    invalidate('map', 'transactions');
  };
  const words = <>Driving to <b className="font-semibold">{name}</b>{!sure && <span className="ml-1.5 text-[12px] font-normal text-muted tnum">· {stop.store?.sure != null ? `${stop.store.sure}% sure` : 'not sure'}</span>}</>;
  if (stores.length < 2) return <Chip>{words}</Chip>;
  return (
    <Dropdown
      value={at >= 0 ? String(at) : null}
      onChange={pick}
      options={stores.map((s, i) => ({ value: String(i), label: [s.address, s.city].filter(Boolean).join(', '), sub: `${s.miles} mi` }))}
      aria-label={`Which ${name}`}
      columns={1}
      className="pointer-events-auto flex items-center gap-1 rounded-xl border border-rule bg-raised/90 px-3 py-1.5 text-[13px] text-ink shadow-sm backdrop-blur transition-colors hover:bg-raised data-[open]:bg-raised"
      trigger={<>{words}<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="ml-1 text-muted"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></>}
    />
  );
}

function Chip({ children }) {
  return <div className="rounded-xl border border-rule bg-raised/90 px-3 py-1.5 text-[13px] text-ink shadow-sm backdrop-blur">{children}</div>;
}
