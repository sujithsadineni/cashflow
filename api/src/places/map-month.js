/**
 * The Map (D446): a month of in-person purchases as each person's days out
 * from home. Pure; tested in map-month.test.js. The route only loads rows.
 *
 *   homeOn     where a person lived on a day, from their statements' mailing addresses
 *   dayRoute   one day's stops in the order the car drives them (nearest first; a guess)
 *   trips      runs of days far from home: a drive, or a flight when it's far
 *   buildMonth all of it for one month
 *
 * Distances are miles as floats: they are drawn and labelled "about", never added to money. With
 * a router (D447) a drive is along real roads and its miles are road miles.
 */

import { zipPoint } from './parse-place.js';
import { placeKey } from '../statements/mailing-address.js';
import AIRPORTS from './us-airports.json' with { type: 'json' };

/** Miles between two points in millionths of a degree (haversine). */
export function miles(a, b) {
  const rad = (e6) => (e6 / 1e6) * (Math.PI / 180);
  const dLat = rad(b.lat_e6 - a.lat_e6), dLng = rad(b.lng_e6 - a.lng_e6);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat_e6)) * Math.cos(rad(b.lat_e6)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

const DAY = 86_400_000;
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const titleCase = (s) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** "1 OAK ST, APT 4, HOLLY SPRINGS, NC 27540" → { city, state, zip } (the street is never kept). */
export function addressTown(line) {
  const parts = (line ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const m = parts.at(-1)?.match(/^([A-Za-z]{2})\s+(\d{5})/);
  if (!m || parts.length < 2) return null;
  return { city: titleCase(parts.at(-2)), state: m[1].toUpperCase(), zip: m[2] };
}

/**
 * Where someone lived on `date`: the town most of their statements printed in the five weeks
 * after it (a card that hasn't caught up with a move is outvoted), newest on a tie; with none
 * in that window, the statement nearest the day. Only the ZIP's centre, never the street.
 * @param statements [{ period_end, line }]
 */
export function homeOn(statements, date, pin = null) {
  const dated = statements.map((s) => ({ ...s, town: addressTown(s.line) })).filter((s) => s.town && zipPoint(s.town.zip));
  if (dated.length === 0) return null;
  const until = addDays(date, 35);
  const near = dated.filter((s) => s.period_end >= date && s.period_end <= until);
  let pick;
  if (near.length) {
    const votes = new Map();
    for (const s of near) {
      const v = votes.get(s.town.zip) ?? { n: 0, last: '', s };
      v.n += 1;
      if (s.period_end >= v.last) { v.last = s.period_end; v.s = s; }
      votes.set(s.town.zip, v);
    }
    pick = [...votes.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last))[0].s;
  } else {
    const gap = (s) => Math.abs(Date.parse(s.period_end) - Date.parse(date));
    pick = [...dated].sort((a, b) => gap(a) - gap(b) || b.period_end.localeCompare(a.period_end))[0];
  }
  const { city, state, zip } = pick.town;
  // The house itself when its address was found on its block (D452); else the ZIP's middle.
  const house = pin?.(pick.line);
  // key: the address's placeKey, which the owner's own pin is kept by (D464).
  const key = placeKey(pick.line);
  return house ? { city, state, lat_e6: house.lat_e6, lng_e6: house.lng_e6, how: 'address', key } : { city, state, ...zipPoint(zip), how: 'zip', key };
}

/** A day's stops, nearest first from `from` (greedy). Statements carry no times, so the order is a guess. */
export function dayRoute(from, stops) {
  const left = [...stops], out = [];
  let at = from;
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (miles(at, left[i]) < miles(at, left[best])) best = i;
    at = left.splice(best, 1)[0];
    out.push(at);
  }
  return out;
}

/** The nearest international airport (else any large one) to a point (D455; OurAirports, public domain). */
export function nearestAirport(p) {
  if (!p) return null;
  const by = (list) => list.reduce((best, a) => (!best || miles(p, a) < miles(p, best) ? a : best), null);
  return by(AIRPORTS.filter((a) => a.intl)) ?? by(AIRPORTS);
}
const airportAt = (a) => ({ city: a.name, state: a.state, lat_e6: a.lat_e6, lng_e6: a.lng_e6 });

export const AWAY_MILES = 150;
export const FLY_MILES = 500;

/**
 * Runs of days a person spent far from home (D446): any day with a stop more than AWAY_MILES
 * from home starts or continues one; a single quiet day inside a run doesn't end it, but going
 * somewhere else far (Raleigh, then Dallas) starts a new one. A trip past FLY_MILES is a flight.
 * @param days [{ date, home, stops }] one person's days in date order
 * @returns [{ from, to, base: { city, state, lat_e6, lng_e6 }, miles, mode: 'drive'|'fly' }]
 */
export function trips(days) {
  const out = [];
  let cur = null;
  for (const d of days) {
    const far = d.home ? d.stops.filter((s) => miles(d.home, s) > AWAY_MILES) : [];
    if (far.length) {
      if (cur && addDays(cur.to, 2) >= d.date && miles(cur.base, far[0]) <= AWAY_MILES) cur.to = d.date;
      else {
        const base = far[0];
        const dist = miles(d.home, base);
        cur = { from: d.date, to: d.date, base: { city: base.city, state: base.state, lat_e6: base.lat_e6, lng_e6: base.lng_e6 }, miles: Math.round(dist), mode: dist > FLY_MILES ? 'fly' : 'drive' };
        out.push(cur);
      }
    }
  }
  return out;
}

/** What a stop is, for its icon on the map. Categories by name; anything else is a shop. */
const KIND = { Fuel: 'fuel', 'EV Charging': 'charge', Dining: 'food', 'Fast Food': 'food', Groceries: 'groceries', Costco: 'groceries', Entertainment: 'fun', Health: 'health', 'Personal Care': 'care', 'Auto Maintenance': 'car', 'Parking & Tolls': 'car' };
export const kindOf = (category) => KIND[category] ?? 'shop';

/**
 * The month for the map.
 * @param people     [{ id, ... }] in order
 * @param statements Map person_id → [{ period_end, line }]
 * @param rows       [{ id, posted_date, amount_cents, person_id, category, merchant, place }] place may be null
 * @param month      'YYYY-MM'
 * @param pin        optional line → { lat_e6, lng_e6 } | null: a mailing address's house (D452)
 * @param lodging    [{ person_id, date, brand, hint }]: hotel charges around the month (D458)
 * @param hotels     optional ({ brand, hint, near }) → a hotel | null: where a trip stayed (D458)
 * @param route      optional (from, to) → { metres, path } | null: driving on real roads (D447);
 *                   without it, or when it finds no way, a hop is a straight line
 * @returns { homes, days, trips, unplaced, far_alone }
 */
export function buildMonth({ people, statements, rows, month, route = null, pin = null, lodging = [], hotels = null }) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dates = Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);

  // Each person's home on each day, from their statements (a move mid-month is two runs).
  const homeBy = new Map();
  for (const p of people) homeBy.set(p.id, new Map(dates.map((d) => [d, homeOn(statements.get(p.id) ?? [], d, pin)])));

  // Stops: a person's purchases in one store on one day are one stop (D454: at the store when it
  // was found, else the town's middle, one stop for the town).
  const stopsBy = new Map(); // `${date}|${person}` → Map(town → stop)
  let unplaced = 0;
  for (const r of rows) {
    if (!r.place) { unplaced += 1; continue; }
    const key = `${r.posted_date}|${r.person_id}`;
    if (!stopsBy.has(key)) stopsBy.set(key, new Map());
    const at = r.store ?? r.place;
    const town = `${r.place.city}|${r.place.state}|${r.store ? `${r.store.lat_e6},${r.store.lng_e6}` : ''}`;
    const stops = stopsBy.get(key);
    if (!stops.has(town)) {
      stops.set(town, {
        city: r.place.city, state: r.place.state, lat_e6: at.lat_e6, lng_e6: at.lng_e6,
        store: r.store ? { name: r.store.name, address: r.store.address, how: r.store.how, sure: r.store.sure ?? null, why: r.store.why ?? null } : null,
        cents: 0, txn_ids: [], kinds: {}, merchants: [],
      });
    }
    const s = stops.get(town);
    s.cents += -r.amount_cents;
    s.txn_ids.push(r.id);
    const k = kindOf(r.category);
    s.kinds[k] = (s.kinds[k] ?? 0) + 1;
    if (r.merchant && !s.merchants.includes(r.merchant)) s.merchants.push(r.merchant);
  }
  const finish = (s) => {
    const { kinds, ...rest } = s;
    return { ...rest, kind: Object.entries(kinds).sort((a, b) => b[1] - a[1])[0][0] };
  };

  // A stale address (D446): when most of a person's days out this month are far from what their
  // statements say, they live elsewhere now. Home for the month is the town they spent in on the
  // most days (source 'spending'). Then trips, so a day away starts and ends at the trip's town.
  const allTrips = [];
  let farAlone = 0;
  for (const p of people) {
    const days = () => dates.map((d) => ({ date: d, home: homeBy.get(p.id).get(d), stops: [...(stopsBy.get(`${d}|${p.id}`)?.values() ?? [])] }));
    const out = days().filter((d) => d.stops.length);
    const far = out.filter((d) => d.home && d.stops.some((s) => miles(d.home, s) > AWAY_MILES));
    if (out.length >= 3 && far.length > out.length / 2) {
      const count = new Map();
      for (const d of out) for (const s of d.stops) {
        const c = count.get(`${s.city}|${s.state}`) ?? { n: 0, s };
        c.n += 1;
        count.set(`${s.city}|${s.state}`, c);
      }
      const { s: top } = [...count.values()].sort((a, b) => b.n - a.n)[0];
      // Someone in the household whose statements put them there: the same house (D452).
      const mid = dates[Math.floor(dates.length / 2)];
      const shared = people.filter((o) => o.id !== p.id).map((o) => ({ o, h: homeBy.get(o.id).get(mid) })).find(({ h }) => h && miles(h, top) <= 20);
      const lived = shared
        ? { ...shared.h, source: 'household', with: shared.o.id }
        : { city: top.city, state: top.state, lat_e6: top.lat_e6, lng_e6: top.lng_e6, how: 'town', source: 'spending' };
      for (const d of dates) homeBy.get(p.id).set(d, lived);
    }
    // A trip needs two purchases away (D446): one far charge on its own is nearly always an online
    // order that prints the shop's town, so it isn't drawn (counted in far_alone).
    for (const t of trips(days())) {
      const run = days().filter((d) => d.date >= t.from && d.date <= t.to);
      const farStops = run.flatMap((d) => d.stops.filter((st) => miles(d.home, st) > AWAY_MILES).map((st) => [d.date, st]));
      if (farStops.reduce((n, [, st]) => n + st.txn_ids.length, 0) >= 2) continue;
      for (const [date, st] of farStops) {
        const day = stopsBy.get(`${date}|${p.id}`);
        for (const [k, v] of day) if (v === st) day.delete(k);
        farAlone += st.txn_ids.length;
      }
    }
    for (const t of trips(days())) allTrips.push({ person_id: p.id, ...t });
  }
  // Where each trip stayed (D458): a hotel charged by them (else by the household) from 45 days
  // before the trip to its last day, found near where they went. It's the trip's base.
  for (const t of allTrips) {
    if (!hotels) break;
    const window = (l) => l.date >= addDays(t.from, -45) && l.date <= t.to && l.brand;
    const mine = lodging.filter((l) => window(l) && l.person_id === t.person_id);
    for (const l of [...mine, ...lodging.filter((x) => window(x) && x.person_id !== t.person_id)]) {
      const h = hotels({ brand: l.brand, hint: l.hint, near: t.base });
      if (h) { t.hotel = { ...h, base: true, hotel: true }; break; }
    }
  }
  const tripOn = (pid, d) => allTrips.find((t) => t.person_id === pid && t.from <= d && d <= t.to);
  const homes = [];
  for (const p of people) {
    for (const d of dates) {
      const h = homeBy.get(p.id).get(d);
      const run = homes.at(-1);
      if (h && run?.person_id === p.id && run.lat_e6 === h.lat_e6 && run.lng_e6 === h.lng_e6) run.to = d;
      else if (h) homes.push({ person_id: p.id, from: d, to: d, source: 'statements', ...h });
    }
  }
  // Each day starts where the person woke up and ends at home, unless their next day out (within
  // two days) is far from home too: then they stay the night. Away, the night is spent at their
  // most recent known address in that state (theirs, else the household's, D455), else where the
  // day ended. A hop past FLY_MILES is a trip by air (D455): drive to the nearest international
  // airport, fly, drive from the one at the other end. Arriving from far, the day goes to that
  // address first. Miles count the driving only.
  const legsBy = new Map(); // `${date}|${person}` → leg
  const at = (x) => (x ? { city: x.city, state: x.state, lat_e6: x.lat_e6, lng_e6: x.lng_e6 } : null);
  const known = [...statements].flatMap(([pid, list]) => list.map((st) => ({ pid, period_end: st.period_end, line: st.line, town: addressTown(st.line) })).filter((x) => x.town));
  /** Their most recent address in a state on or before a day (theirs first), as a point near `region`. */
  const baseFor = (pid, state, date, region) => {
    const mine = (who) => known.filter((k) => (who === 'me' ? k.pid === pid : k.pid !== pid) && k.town.state === state && k.period_end <= addDays(date, 35));
    for (const pool of [mine('me'), mine('them')]) {
      const k = pool.sort((a, b) => b.period_end.localeCompare(a.period_end))[0];
      if (!k) continue;
      const pt = pin?.(k.line) ?? zipPoint(k.town.zip);
      if (pt && miles(pt, region) <= AWAY_MILES) return { city: k.town.city, state, lat_e6: pt.lat_e6, lng_e6: pt.lng_e6, base: true };
    }
    return null;
  };
  for (const p of people) {
    const out = dates.filter((d) => stopsBy.get(`${d}|${p.id}`)?.size);
    let woke = null;
    out.forEach((d, k) => {
      const home = homeBy.get(p.id).get(d);
      const far = (x) => Boolean(home && x && miles(home, x) > AWAY_MILES);
      const stops = [...stopsBy.get(`${d}|${p.id}`).values()];
      const region = stops.find(far) ?? null;
      const hotel = tripOn(p.id, d)?.hotel;
      const base = region ? (hotel ? { city: hotel.city ?? region.city, state: hotel.state ?? region.state, lat_e6: hotel.lat_e6, lng_e6: hotel.lng_e6, base: true, name: hotel.name } : baseFor(p.id, region.state, d, region)) : null;
      const start = woke ?? home;
      // Arriving by air, the day goes to where they stay first; driving, they shop on the way (D458).
      const arriving = Boolean(start && region && base && miles(start, region) > FLY_MILES);
      const order = dayRoute((arriving ? base : start) ?? stops[0], stops);
      const next = out[k + 1];
      const stay = far(order.at(-1)) && next && next <= addDays(d, 2) && [...stopsBy.get(`${next}|${p.id}`).values()].some(far);
      const sleep = stay ? (base ?? order.at(-1)) : home;
      woke = stay ? sleep : null;

      // The day as segments: drives (on the roads), stops, airports and flights.
      const segs = [];
      let driven = 0, flights = 0;
      const drive = (a, b) => {
        if (!a || !b) return;
        const straight = miles(a, b);
        if (straight < 0.05) return;
        const road = route ? route(a, b) : null;
        driven += road ? road.metres / 1609.344 : straight;
        // A drive that parks (D465) starts or ends in its parking space, not on the pin.
        // back: points driven in reverse out of a space; lot: points at each end in a lot (D469).
        segs.push({ kind: 'drive', from: { ...at(a), ...road?.from }, to: { ...at(b), ...road?.to }, path: road?.path ?? null, ...(road?.lot ? { back: road.back, lot: road.lot } : {}) });
      };
      const go = (a, b) => {
        if (!a || !b) return;
        if (miles(a, b) <= FLY_MILES) return drive(a, b);
        const [ap, bp] = [nearestAirport(a), nearestAirport(b)];
        if (!ap || !bp || ap.code === bp.code) return drive(a, b);
        drive(a, ap);
        segs.push({ kind: 'airport', at: airportAt(ap), code: ap.code });
        segs.push({ kind: 'fly', from: airportAt(ap), to: airportAt(bp), codes: [ap.code, bp.code] });
        flights += 1;
        segs.push({ kind: 'airport', at: airportAt(bp), code: bp.code });
        drive(bp, b);
      };
      let here = start;
      if (arriving) { go(here, base); here = base; }
      order.forEach((s, i) => { go(here, s); segs.push({ kind: 'stop', i }); here = s; });
      go(here, sleep);

      legsBy.set(`${d}|${p.id}`, {
        person_id: p.id,
        away: far(start) || order.some(far),
        // Parked (D465): the day starts and ends in the space the first and last drives use.
        start: segs[0]?.kind === 'drive' ? segs[0].from : at(start),
        end: segs.at(-1)?.kind === 'drive' ? segs.at(-1).to : at(sleep),
        base: base && (arriving || stay || far(start)) ? at(base) : null,
        stops: order.map(finish),
        route: segs,
        miles: Math.round(driven),
        flights,
      });
    });
  }
  const days = dates
    .map((d) => ({ date: d, legs: people.map((p) => legsBy.get(`${d}|${p.id}`)).filter(Boolean) }))
    .filter((d) => d.legs.length);

  // The places to pin on the map (D458): homes now, homes before (other towns and states), the
  // airports flown from and to, the hotels stayed at.
  const places = [];
  // Homes and homes before are each person's own (two people at one house: a pin each, D462), so
  // picking one person still shows theirs.
  const seen = (kind, x, pid) => places.some((q) => q.kind === kind && (pid == null || q.person_id === pid) && miles(q, x) < 0.5);
  for (const h of homes) if (!seen('home', h, h.person_id)) places.push({ kind: 'home', person_id: h.person_id, label: h.city, city: h.city, state: h.state, lat_e6: h.lat_e6, lng_e6: h.lng_e6, key: h.key ?? null });
  for (const k of known) {
    const pt = pin?.(k.line) ?? zipPoint(k.town.zip);
    if (!pt || places.some((q) => q.kind === 'home' && q.person_id === k.pid && miles(q, pt) < 2) || seen('old_home', pt, k.pid)) continue;
    places.push({ kind: 'old_home', person_id: k.pid, label: `${k.town.city}, ${k.town.state}`, city: k.town.city, state: k.town.state, lat_e6: pt.lat_e6, lng_e6: pt.lng_e6, key: placeKey(k.line) });
  }
  for (const day of days) for (const leg of day.legs) for (const sg of leg.route) {
    if (sg.kind === 'airport' && !places.some((q) => q.kind === 'airport' && q.label === sg.code)) places.push({ kind: 'airport', label: sg.code, name: sg.at.city, lat_e6: sg.at.lat_e6, lng_e6: sg.at.lng_e6 });
  }
  for (const t of allTrips) if (t.hotel && !seen('hotel', t.hotel)) places.push({ kind: 'hotel', person_id: t.person_id, label: t.hotel.name, address: t.hotel.address, lat_e6: t.hotel.lat_e6, lng_e6: t.hotel.lng_e6 });
  return { homes, days, trips: allTrips, unplaced, far_alone: farAlone, places };
}
