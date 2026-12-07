import { test } from 'node:test';
import assert from 'node:assert/strict';
import { miles, addressTown, homeOn, dayRoute, trips, buildMonth } from './map-month.js';
import { townPlace } from './parse-place.js';

// Towns from the Census list; addresses made up (D446).
const hollySprings = townPlace('Holly Springs', 'NC'), cary = townPlace('Cary', 'NC'), durham = townPlace('Durham', 'NC'), raleigh = townPlace('Raleigh', 'NC');
const irving = townPlace('Irving', 'TX'), asheville = townPlace('Asheville', 'NC');

test('miles between towns, and a mailing address as a town without its street', () => {
  assert.ok(Math.abs(miles(hollySprings, raleigh) - 15) < 5, `${miles(hollySprings, raleigh)}`);
  assert.ok(miles(hollySprings, irving) > 1000);
  assert.deepEqual(addressTown('1 OAK ST, APT 4, HOLLY SPRINGS, NC 27540'), { city: 'Holly Springs', state: 'NC', zip: '27540' });
  assert.equal(addressTown('NO ZIP HERE'), null);
});

test('home on a day: what most statements in the next five weeks say, so a stale card is outvoted', () => {
  const s = [
    { period_end: '2026-08-10', line: '1 A ST, WAKE FOREST, NC 27587' },
    { period_end: '2026-09-07', line: '2 B ST, HOLLY SPRINGS, NC 27540' },
    { period_end: '2026-09-12', line: '2 B ST, HOLLY SPRINGS, NC 27540' },
    { period_end: '2026-09-20', line: '1 A ST, WAKE FOREST, NC 27587' }, // a card that hasn't caught up
  ];
  assert.equal(homeOn(s, '2026-08-01').city, 'Wake Forest');
  assert.equal(homeOn(s, '2026-09-01').city, 'Holly Springs');
  assert.equal(homeOn(s, '2027-03-01').city, 'Wake Forest', 'past the last statement: the nearest one');
  assert.equal(homeOn([], '2026-09-01'), null);
  assert.equal(homeOn(s, '2026-09-01').line, undefined, 'the street never leaves');
  const house = homeOn(s, '2026-09-01', (line) => (line.startsWith('2 B ST') ? { lat_e6: 35_700_001, lng_e6: -78_800_001 } : null));
  assert.deepEqual([house.lat_e6, house.how], [35_700_001, 'address'], 'the house when its address was found (D452)');
  assert.equal(homeOn(s, '2026-08-01', () => null).how, 'zip');
});

test('a day\'s stops nearest first from home', () => {
  const route = dayRoute(hollySprings, [durham, cary, raleigh]);
  assert.deepEqual(route.map((s) => s.city), ['Cary', 'Raleigh', 'Durham']);
});

test('trips: far days in a run, a quiet day inside one, and a flight when it is far', () => {
  const day = (date, ...stops) => ({ date, home: hollySprings, stops });
  const t = trips([day('2026-09-01', cary), day('2026-09-03', irving), day('2026-09-05', irving), day('2026-09-06'), day('2026-09-09', asheville), day('2026-09-12', asheville)]);
  assert.deepEqual(t.map((x) => [x.from, x.to, x.base.city, x.mode]), [
    ['2026-09-03', '2026-09-05', 'Irving', 'fly'],
    ['2026-09-09', '2026-09-09', 'Asheville', 'drive'],
    ['2026-09-12', '2026-09-12', 'Asheville', 'drive'],
  ]);
});

test('the month: homes, a person\'s stops in a town as one, routes from home or from the trip, unplaced counted', () => {
  const at = (p) => ({ city: p.city, state: p.state, lat_e6: p.lat_e6, lng_e6: p.lng_e6 });
  const row = (id, date, person, place, cents, category = 'Dining') => ({ id, posted_date: date, amount_cents: -cents, person_id: person, category, merchant: `M${id}`, place: place && at(place) });
  const m = buildMonth({
    month: '2026-09',
    people: [{ id: 1 }, { id: 2 }],
    statements: new Map([[1, [{ period_end: '2026-10-01', line: '2 B ST, HOLLY SPRINGS, NC 27540' }]], [2, []]]),
    rows: [
      row(1, '2026-09-02', 1, durham, 1000), row(2, '2026-09-02', 1, cary, 500, 'Fuel'), row(3, '2026-09-02', 1, cary, 250, 'Fuel'),
      row(4, '2026-09-10', 1, irving, 2000), row(5, '2026-09-11', 1, irving, 300),
      row(6, '2026-09-02', 1, null, 999),
      row(7, '2026-09-02', 2, raleigh, 100),
      row(8, '2026-09-04', 1, cary, 100), row(9, '2026-09-15', 1, durham, 100), row(10, '2026-09-20', 1, raleigh, 100),
      row(11, '2026-09-25', 1, asheville, 4200), // one charge far away on its own: an online order
    ],
  });
  assert.deepEqual(m.homes.map((h) => [h.person_id, h.from, h.to, h.city, h.source]), [[1, '2026-09-01', '2026-09-30', 'Holly Springs', 'statements']]);
  assert.equal(m.unplaced, 1);
  const sep2 = m.days.find((d) => d.date === '2026-09-02');
  const me = sep2.legs.find((l) => l.person_id === 1);
  assert.deepEqual(me.stops.map((s) => [s.city, s.cents, s.kind, s.txn_ids.length]), [['Cary', 750, 'fuel', 2], ['Durham', 1000, 'food', 1]]);
  assert.ok(me.miles > 20 && me.miles < 80, `${me.miles}`);
  assert.equal(sep2.legs.find((l) => l.person_id === 2).miles, 0, 'no home on file: stops, no distance');
  assert.deepEqual(m.trips.map((t) => [t.person_id, t.from, t.to, t.mode]), [[1, '2026-09-10', '2026-09-11', 'fly']]);
  const away = m.days.find((d) => d.date === '2026-09-11').legs[0];
  assert.equal(away.away, true);
  const kinds = (leg) => leg.route.map((x) => (x.kind === 'airport' ? x.code : x.kind));
  const out = m.days.find((d) => d.date === '2026-09-10').legs[0];
  assert.deepEqual([out.start.city, out.end.city, kinds(out)], ['Holly Springs', 'Irving', ['drive', 'RDU', 'fly', 'DFW', 'drive', 'stop']], 'drives to the airport, flies, drives on, stays the night (D455)');
  assert.deepEqual([away.start.city, away.end.city, kinds(away), away.flights], ['Irving', 'Holly Springs', ['stop', 'drive', 'DFW', 'fly', 'RDU', 'drive'], 1], 'wakes there, flies home');
  assert.ok(away.miles > 0 && away.miles < 60, `only the drives to and from the airports count: ${away.miles}`);
  assert.ok(!('line' in out.start), 'no street');
  assert.equal(m.far_alone, 1);
  assert.equal(m.days.some((d) => d.date === '2026-09-25'), false, 'the lone far charge is not drawn');
});

test('away for weeks is where they live: home is the town they spent in most, not a trip', () => {
  const row = (id, date) => ({ id, posted_date: date, amount_cents: -100, person_id: 1, category: 'Dining', merchant: 'M', place: { ...irving } });
  const m = buildMonth({
    month: '2026-10',
    people: [{ id: 1 }],
    statements: new Map([[1, [{ period_end: '2026-10-20', line: '2 B ST, HOLLY SPRINGS, NC 27540' }]]]),
    rows: ['02', '06', '11', '17', '23', '28'].map((d, i) => row(i + 1, `2026-10-${d}`)),
  });
  assert.deepEqual(m.trips, []);
  assert.deepEqual(m.homes.map((h) => [h.from, h.to, h.city, h.source]), [['2026-10-01', '2026-10-31', 'Irving', 'spending']]);
  // With someone in the household living there by their statements: their house (D452).
  const shared = buildMonth({
    month: '2026-10',
    people: [{ id: 1 }, { id: 2 }],
    statements: new Map([[1, [{ period_end: '2026-10-20', line: '2 B ST, HOLLY SPRINGS, NC 27540' }]], [2, [{ period_end: '2026-10-20', line: '9 C ST, IRVING, TX 75061' }]]]),
    rows: ['02', '06', '11', '17', '23', '28'].map((d, i) => row(i + 1, `2026-10-${d}`)),
    pin: (line) => (line.startsWith('9 C ST') ? { lat_e6: 32_850_000, lng_e6: -96_960_000 } : null),
  });
  const mine = shared.homes.find((h) => h.person_id === 1);
  assert.deepEqual([mine.source, mine.with, mine.lat_e6], ['household', 2, 32_850_000]);
});

test('with a router, a drive follows its road and counts road miles; without one, a straight line', () => {
  const row = (id, date) => ({ id, posted_date: date, amount_cents: -100, person_id: 1, category: 'Dining', merchant: 'M', place: { ...cary } });
  const args = { month: '2026-09', people: [{ id: 1 }], statements: new Map([[1, [{ period_end: '2026-10-01', line: '2 B ST, HOLLY SPRINGS, NC 27540' }]]]), rows: [row(1, '2026-09-02')] };
  const plain = buildMonth(args).days[0].legs[0];
  assert.deepEqual(plain.route.map((x) => [x.kind, x.path ?? null]), [['drive', null], ['stop', null], ['drive', null]]);
  const calls = [];
  const routed = buildMonth({ ...args, route: (a, b) => { calls.push([a.city, b.city]); return { metres: 16093.44, path: [1, 2, 3, 4] }; } }).days[0].legs[0];
  assert.deepEqual(calls, [['Holly Springs', 'Cary'], ['Cary', 'Holly Springs']]);
  assert.deepEqual(routed.route.filter((x) => x.kind === 'drive').map((x) => x.path), [[1, 2, 3, 4], [1, 2, 3, 4]]);
  assert.equal(routed.miles, 20, 'ten road miles each way');
});

test('two stores in one town are two stops, each at its store; no store found keeps the town (D454)', () => {
  const at = (p) => ({ city: p.city, state: p.state, lat_e6: p.lat_e6, lng_e6: p.lng_e6 });
  const row = (id, store) => ({ id, posted_date: '2026-09-02', amount_cents: -100, person_id: 1, category: 'Dining', merchant: `M${id}`, place: at(cary), store });
  const m = buildMonth({
    month: '2026-09', people: [{ id: 1 }],
    statements: new Map([[1, [{ period_end: '2026-10-01', line: '2 B ST, HOLLY SPRINGS, NC 27540' }]]]),
    rows: [row(1, { lat_e6: 35_790_000, lng_e6: -78_780_000, name: 'Grocer', address: '1 Main St', how: 'name' }), row(2, { lat_e6: 35_760_000, lng_e6: -78_800_000, name: 'Cafe', address: '9 Elm St', how: 'phone' }), row(3, null)],
  });
  const stops = m.days[0].legs[0].stops;
  assert.equal(stops.length, 3);
  assert.deepEqual(stops.filter((s) => s.store).map((s) => s.store.name).sort(), ['Cafe', 'Grocer']);
  assert.ok(stops.every((s) => s.city === 'Cary'));
  assert.equal(stops.find((s) => !s.store).lat_e6, cary.lat_e6, 'not found: the town\'s middle');
});

test('away by air: the day goes from the arrival airport to their known address there, and sleeps there (D455)', () => {
  const row = (id, date) => ({ id, posted_date: date, amount_cents: -1000, person_id: 1, category: 'Dining', merchant: 'M', place: { city: 'Irving', state: 'TX', lat_e6: irving.lat_e6, lng_e6: irving.lng_e6 } });
  const m = buildMonth({
    month: '2026-09', people: [{ id: 1 }],
    statements: new Map([[1, [
      { period_end: '2025-03-01', line: '9 OLD RD, GARLAND, TX 75040' }, // where they used to live in that state
      { period_end: '2026-10-01', line: '2 B ST, HOLLY SPRINGS, NC 27540' },
    ]]]),
    rows: [
      row(1, '2026-09-10'), row(2, '2026-09-11'), row(3, '2026-09-12'),
      // Ordinary days at home, so it's a trip, not a move (D446).
      ...['02', '04', '20', '24'].map((d, i) => ({ ...row(10 + i, `2026-09-${d}`), place: { city: 'Cary', state: 'NC', lat_e6: cary.lat_e6, lng_e6: cary.lng_e6 } })),
    ],
  });
  const kinds = (leg) => leg.route.map((x) => (x.kind === 'airport' ? x.code : x.kind));
  const [first, mid, last] = ['10', '11', '12'].map((d) => m.days.find((x) => x.date === `2026-09-${d}`).legs[0]);
  assert.deepEqual(kinds(first), ['drive', 'RDU', 'fly', 'DFW', 'drive', 'drive', 'stop', 'drive']);
  assert.equal(first.route[4].to.city, 'Garland', 'from DFW to the old address first');
  assert.deepEqual([first.end.city, first.base.city], ['Garland', 'Garland'], 'and the night there');
  assert.deepEqual([mid.start.city, mid.end.city], ['Garland', 'Garland']);
  assert.deepEqual(kinds(last).slice(-4), ['DFW', 'fly', 'RDU', 'drive'], 'home by air on the last day');
});

test('a trip stays at its hotel: shops on the way, sleeps there, starts there; the hotel is pinned (D458)', () => {
  const savannah = townPlace('Savannah', 'GA'), pooler = townPlace('Pooler', 'GA'), home = townPlace('Lawrenceville', 'GA');
  const row = (id, date, p) => ({ id, posted_date: date, amount_cents: -1000, person_id: 1, category: 'Dining', merchant: `M${id}`, place: { city: p.city, state: p.state, lat_e6: p.lat_e6, lng_e6: p.lng_e6 } });
  const hotel = { name: 'Holiday Inn Savannah', city: 'Savannah', state: 'GA', lat_e6: 32_080_000, lng_e6: -81_090_000, address: '1 Bay St' };
  const asked = [];
  const m = buildMonth({
    month: '2026-11', people: [{ id: 1 }],
    statements: new Map([[1, [{ period_end: '2026-11-20', line: '2 B ST, LAWRENCEVILLE, GA 30043' }]]]),
    rows: [row(1, '2026-11-06', home), row(2, '2026-11-06', pooler), row(3, '2026-11-07', savannah), ...['02', '10', '12', '20'].map((d, i) => row(10 + i, `2026-11-${d}`, home))],
    lodging: [{ person_id: 1, date: '2026-11-05', brand: 'HOLIDAY INN', hint: 'SA' }],
    hotels: (q) => { asked.push(q); return hotel; },
  });
  assert.equal(asked[0].brand, 'HOLIDAY INN');
  const [first, second] = ['06', '07'].map((d) => m.days.find((x) => x.date === `2026-11-${d}`).legs[0]);
  assert.deepEqual(first.stops.map((s) => s.city), ['Lawrenceville', 'Pooler'], 'driving: the shopping on the way first');
  assert.deepEqual([first.end.city, first.end.lat_e6], ['Savannah', hotel.lat_e6], 'the night at the hotel');
  assert.deepEqual([second.start.lat_e6, second.end.city], [hotel.lat_e6, 'Lawrenceville'], 'the next day from the hotel, then home');
  assert.ok(m.places.some((q) => q.kind === 'hotel' && q.label === 'Holiday Inn Savannah'));
  assert.ok(m.places.some((q) => q.kind === 'home'));
});

test('two people at one house: a home pin each, so either one picked still has theirs (D462)', () => {
  const row = (id, pid) => ({ id, posted_date: '2026-09-02', amount_cents: -100, person_id: pid, category: 'Dining', merchant: 'M', place: { ...cary } });
  const line = '2 B ST, HOLLY SPRINGS, NC 27540';
  const m = buildMonth({ month: '2026-09', people: [{ id: 1 }, { id: 2 }], statements: new Map([[1, [{ period_end: '2026-10-01', line }]], [2, [{ period_end: '2026-10-01', line }]]]), rows: [row(1, 1), row(2, 2)] });
  assert.deepEqual(m.places.filter((q) => q.kind === 'home').map((q) => q.person_id).sort(), [1, 2]);
});
