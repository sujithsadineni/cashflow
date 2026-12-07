/**
 * The Map routes (D446): a month's purchases as stops from home, the owner's "Where was this?"
 * answers, and a person's car. Throwaway database; made-up people and shops.
 */
// No household map data in tests: no roads, homes or stores (D454).
process.env.MAP_DATA = '/nonexistent/cashflow-map-data';
import { dbAvailable, migrate, teardown } from '../testing/db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

let base, server, query;
before(async () => {
  if (!dbAvailable) return;
  await migrate();
  ({ query } = await import('../core/db.js'));
  const { app } = await import('../index.js');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => { server?.close(); await teardown(); });
const skip = !dbAvailable && 'needs a local Postgres';
const one = async (sql, params) => (await query(sql, params)).rows[0];
const send = (method, path, body) => fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('a month on the map: home from statements, stops by town, online and off-map rows left out, answers kept', { skip }, async () => {
  const person = await one(`INSERT INTO person (name) VALUES ('Alex') RETURNING id`);
  const card = await one(`INSERT INTO account (person_id, name, account_type, issuer, mask) VALUES ($1, 'Card', 'CREDIT_CARD', 'Barclays', '1111') RETURNING id`, [person.id]);
  const batch = await one(`INSERT INTO import_batch (original_filename, stored_path, file_type, file_hash, status, account_id, parse_method)
    VALUES ('s.pdf', 'data/s.pdf', 'PDF', 'map-1', 'APPROVED', $1, 'local') RETURNING id`, [card.id]);
  await query(`INSERT INTO statement (import_batch_id, account_id, period_start, period_end, mailing_address) VALUES ($1, $2, '2026-09-06', '2026-10-05', '9 TEST LN, HOLLY SPRINGS, NC 27540')`, [batch.id, card.id]);
  const dining = await one(`SELECT id FROM category WHERE name = 'Dining'`);
  const subs = await one(`SELECT id FROM category WHERE name = 'Subscriptions'`);
  const add = (date, description, cents, category = dining.id, type = 'purchase') => one(
    `INSERT INTO transaction (account_id, posted_date, description, amount_cents, txn_type, category_id, dedupe_hash)
     VALUES ($1, $2::date, $3, $4::int, $5, $6, md5($3 || $2::text || $4::int::text)) RETURNING id`, [card.id, date, description, cents, type, category]);
  await add('2026-09-02', 'NOODLE BAR CARY NC', -1200);
  await add('2026-09-02', 'TACO SPOT 0042 CARY NCUSA', -800);
  await add('2026-09-03', 'BAKERY RALEIGH NC', -500);
  await add('2026-09-03', 'STREAMING CO BURBANK CA', -1599, subs.id);             // off the map: a head office
  await add('2026-09-04', 'COFFEE CO 8007827282 800-782-7282 WA', -450);          // online
  await add('2026-09-05', 'PAYMENT THANK YOU', 5000, null, 'payment');            // not a purchase
  const lost = await add('2026-09-06', 'FOOD TRUCK [redacted] NC', -900);          // no town

  const get = async () => (await fetch(`${base}/map/month?month=2026-09`)).json();
  let m = await get();
  assert.deepEqual(m.homes.map((h) => [h.person_id, h.city, h.state, h.source]), [[person.id, 'Holly Springs', 'NC', 'statements']]);
  assert.ok(!JSON.stringify(m).includes('TEST LN'), 'the street never leaves the server');
  assert.deepEqual(m.days.map((d) => [d.date, d.legs[0].stops.map((s) => `${s.city}:${s.cents}`).join(',')]), [['2026-09-02', 'Cary:2000'], ['2026-09-03', 'Raleigh:500']]);
  assert.equal(m.unplaced, 1);
  assert.deepEqual((await (await fetch(`${base}/map/unplaced?month=2026-09`)).json()).map((r) => r.id), [lost.id]);
  assert.equal((await fetch(`${base}/map/month?month=2026-13`)).status, 400);

  // "Where was this?": a town from the Census list, then "not a place"; each audited.
  assert.equal((await send('PUT', `/map/places/${lost.id}`, { how: 'town', city: 'Nowhereville', state: 'NC' })).status, 400);
  assert.equal((await send('PUT', `/map/places/${lost.id}`, { how: 'town', city: 'durham', state: 'nc' })).status, 200);
  m = await get();
  assert.deepEqual(m.days.at(-1).legs[0].stops.map((s) => s.city), ['Durham']);
  assert.equal(m.unplaced, 0);
  assert.equal((await send('PUT', `/map/places/${lost.id}`, { how: 'none' })).status, 200);
  m = await get();
  assert.equal(m.days.length, 2);
  assert.equal(m.unplaced, 0, 'not a place: neither drawn nor asked again');
  const audits = await query(`SELECT detail FROM audit_log WHERE action = 'transaction.place_set' AND entity_id = $1 ORDER BY id`, [lost.id]);
  assert.equal(audits.rows.length, 2);
  assert.equal(audits.rows[1].detail.before.city, 'Durham');
  assert.equal((await send('PUT', '/map/places/999999', { how: 'none' })).status, 404);
});

test('a person\'s car: shapes from a fixed list, a hex colour, audited', { skip }, async () => {
  const person = await one(`INSERT INTO person (name) VALUES ('Sam') RETURNING id`);
  const res = await send('PATCH', `/people/${person.id}/car`, { car_name: 'Model Y', car_shape: 'suv', car_color: '#3366ff' });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { id: person.id, name: 'Sam', nickname: null, avatar: null, car_name: 'Model Y', car_shape: 'suv', car_color: '#3366ff' });
  assert.equal((await send('PATCH', `/people/${person.id}/car`, { car_name: null, car_shape: 'rocket', car_color: null })).status, 400);
  assert.equal((await send('PATCH', `/people/${person.id}/car`, { car_name: null, car_shape: 'van', car_color: 'blue' })).status, 400);
  const people = await (await fetch(`${base}/people`)).json();
  assert.equal(people.find((p) => p.id === person.id).car_shape, 'suv');
  assert.equal((await query(`SELECT count(*)::int AS n FROM audit_log WHERE action = 'person.car_set'`)).rows[0].n, 1);
});

test('road layers: only built layer names are served', { skip }, async () => {
  const index = await (await fetch(`${base}/map/roads`)).json();
  assert.ok(Array.isArray(index.layers));
  for (const bad of ['..%2F..%2F.env', 'graph', 'county-1', 'index']) assert.equal((await fetch(`${base}/map/roads/${bad}`)).status, 404, bad);
  if (index.layers.length) assert.equal((await fetch(`${base}/map/roads/${index.layers[0].name}`)).status, 200);
});

test('a town given here shows in Transactions too; who spent it can be anyone in the household (D448)', { skip }, async () => {
  const [a, b] = [await one(`INSERT INTO person (name) VALUES ('Riley Test') RETURNING id`), await one(`INSERT INTO person (name) VALUES ('Jordan Test') RETURNING id`)];
  const card = await one(`INSERT INTO account (person_id, name, account_type, issuer, mask) VALUES ($1, 'Riley Card', 'CREDIT_CARD', 'Chase', '4444') RETURNING id`, [a.id]);
  const t = await one(`INSERT INTO transaction (account_id, posted_date, description, amount_cents, txn_type, dedupe_hash)
    VALUES ($1, '2026-08-03', 'PARK SHOP [redacted] GA', -3852, 'purchase', 'd448-1') RETURNING id`, [card.id]);
  const row = async () => (await (await fetch(`${base}/transactions?account_id=${card.id}`)).json()).rows.find((r) => r.id === t.id);

  assert.equal((await row()).place, null, 'the line names no town');
  await send('PUT', `/map/places/${t.id}`, { how: 'town', city: 'Atlanta', state: 'GA' });
  const edited = await row();
  assert.deepEqual([edited.place.label, edited.place.edited], ['Atlanta, GA', true]);
  const places = await (await fetch(`${base}/transactions/places`)).json();
  assert.ok(places.some((p) => p.key === 'Atlanta|GA'), 'the Where filter knows it');
  // A street typed with it (D473): shown first, at 100% sure.
  await send('PUT', `/map/places/${t.id}`, { how: 'town', city: 'Atlanta', state: 'GA', address: '12 Made Up St' });
  const typed = (await row()).place;
  assert.deepEqual([typed.address, typed.sure, typed.why], ['12 Made Up St', 100, 'set by you']);
  await send('PUT', `/map/places/${t.id}`, { how: 'none' });
  assert.equal((await row()).place.label, 'Online');

  assert.equal((await row()).person_id, a.id, 'the card\'s owner by default');
  const res = await send('PATCH', `/transactions/${t.id}`, { spender_person_id: b.id });
  assert.equal(res.status, 200);
  assert.equal((await row()).person_id, b.id, 'whoever spent it, on anyone\'s card');
  const byPerson = (await (await fetch(`${base}/transactions?person_id=${b.id}`)).json()).rows.map((r) => r.id);
  assert.ok(byPerson.includes(t.id), 'the person filter follows it');
  assert.equal((await send('PATCH', `/transactions/${t.id}`, { spender_person_id: 999999 })).status, 400);
  await send('PATCH', `/transactions/${t.id}`, { spender_person_id: null });
  assert.equal((await row()).person_id, a.id, 'cleared: back to the card\'s owner');
  const audits = await query(`SELECT detail FROM audit_log WHERE action = 'transaction.edited' AND entity_id = $1 ORDER BY id`, [t.id]);
  assert.equal(audits.rows.length, 2);
  assert.deepEqual(audits.rows[0].detail.changed, ['spender_person_id']);
});

test('the street map: only its own files are served (D451)', { skip }, async () => {
  const res = await fetch(`${base}/map/basemap`);
  assert.equal(res.status, 200);
  for (const bad of ['region.geojson', 'index.json', '..%2Fgraph.json', 'fonts/Other%20Font/0-255.pbf', 'sprites/evil.svg']) {
    assert.equal((await fetch(`${base}/map/basemap/${bad}`)).status, 404, bad);
  }
});

test('the owner can drag a home to the house: kept by address, for everyone there, audited (D464)', { skip }, async () => {
  const person = await one(`INSERT INTO person (name) VALUES ('Pin Test') RETURNING id`);
  const card = await one(`INSERT INTO account (person_id, name, account_type, issuer, mask) VALUES ($1, 'Pin Card', 'CREDIT_CARD', 'Chase', '5555') RETURNING id`, [person.id]);
  const batch = await one(`INSERT INTO import_batch (original_filename, stored_path, file_type, file_hash, status, account_id, parse_method)
    VALUES ('p.pdf', 'data/p.pdf', 'PDF', 'map-pin', 'APPROVED', $1, 'local') RETURNING id`, [card.id]);
  await query(`INSERT INTO statement (import_batch_id, account_id, period_start, period_end, mailing_address) VALUES ($1, $2, '2026-07-06', '2026-08-05', '12 PIN CT APT 3, CARY, NC 27513')`, [batch.id, card.id]);
  await query(`INSERT INTO transaction (account_id, posted_date, description, amount_cents, txn_type, dedupe_hash) VALUES ($1, '2026-07-10', 'NOODLE BAR CARY NC', -900, 'purchase', 'd464-1')`, [card.id]);
  const home = async () => (await (await fetch(`${base}/map/month?month=2026-07`)).json()).places.find((q) => q.kind === 'home' && q.person_id === person.id);

  const was = await home();
  assert.equal(was.key, '12-3|27513', 'the pin carries its address key (house and unit numbers, ZIP), not the street');
  assert.equal((await send('PUT', '/map/home-pin', { key: 'nope', lat_e6: 1, lng_e6: 1 })).status, 400);
  assert.equal((await send('PUT', '/map/home-pin', { key: was.key, lat_e6: 91_000_000, lng_e6: 1 })).status, 400);
  assert.equal((await send('PUT', '/map/home-pin', { key: was.key, lat_e6: 35_790_000, lng_e6: -78_780_000 })).status, 200);
  assert.deepEqual([(await home()).lat_e6, (await home()).lng_e6], [35_790_000, -78_780_000]);
  await send('PUT', '/map/home-pin', { key: was.key, lat_e6: 35_791_000, lng_e6: -78_781_000 });
  assert.equal((await home()).lat_e6, 35_791_000, 'moved again: changed in place');
  const audits = await query(`SELECT detail FROM audit_log WHERE action = 'home.pin_set' ORDER BY id`);
  assert.equal(audits.rows.length, 2);
  assert.deepEqual(audits.rows[1].detail.before, { lat_e6: 35_790_000, lng_e6: -78_780_000 });
});

test('the store itself can be picked: the stop goes there, Transactions shows its town, audited (D466)', { skip }, async () => {
  const person = await one(`INSERT INTO person (name) VALUES ('Store Test') RETURNING id`);
  const card = await one(`INSERT INTO account (person_id, name, account_type, issuer, mask) VALUES ($1, 'Store Card', 'CREDIT_CARD', 'Chase', '6666') RETURNING id`, [person.id]);
  const t = await one(`INSERT INTO transaction (account_id, posted_date, description, amount_cents, txn_type, dedupe_hash)
    VALUES ($1, '2026-06-03', 'PIZZA PLACE 123 CARY NC', -1454, 'purchase', 'd466-1') RETURNING id`, [card.id]);
  const list = await (await fetch(`${base}/map/stores?txn=${t.id}&lat_e6=35790000&lng_e6=-78780000`)).json();
  assert.deepEqual(list.stores, [], 'no stores built in tests');
  assert.equal((await fetch(`${base}/map/stores?txn=999999&lat_e6=1&lng_e6=1`)).status, 404);

  const pick = { how: 'store', name: 'Pizza Place', address: '9 Test Pkwy', city: 'Cary', state: 'nc', lat_e6: 35_771_000, lng_e6: -78_801_000 };
  assert.equal((await send('PUT', `/map/places/${t.id}`, { ...pick, lat_e6: 99_000_000 })).status, 400);
  assert.equal((await send('PUT', `/map/places/${t.id}`, pick)).status, 200);
  const m = await (await fetch(`${base}/map/month?month=2026-06`)).json();
  const stop = m.days.flatMap((d) => d.legs).filter((l) => l.person_id === person.id).flatMap((l) => l.stops).find((s) => s.txn_ids.includes(t.id));
  assert.deepEqual([stop.store.name, stop.store.how, stop.lat_e6, stop.lng_e6], ['Pizza Place', 'picked', 35_771_000, -78_801_000]);
  const row = (await (await fetch(`${base}/transactions?account_id=${card.id}`)).json()).rows.find((r) => r.id === t.id);
  assert.equal(row.place.label, 'Cary, NC');
  const audit = await one(`SELECT detail FROM audit_log WHERE action = 'transaction.place_set' AND entity_id = $1 ORDER BY id DESC LIMIT 1`, [t.id]);
  assert.equal(audit.detail.after.store_name, 'Pizza Place');
});

test("Location's search, a shared answer, History in words, and back to the statement (D474)", { skip }, async () => {
  const person = await one(`INSERT INTO person (name) VALUES ('Casey Test') RETURNING id`);
  const card = await one(`INSERT INTO account (person_id, name, account_type, issuer, mask) VALUES ($1, 'Casey Card', 'CREDIT_CARD', 'Chase', '5555') RETURNING id`, [person.id]);
  const add = (n) => one(`INSERT INTO transaction (account_id, posted_date, description, merchant, amount_cents, txn_type, dedupe_hash)
    VALUES ($1, '2026-08-0${n}', 'BIG BOX #4321 DURHAM NC', 'Big Box', -1000, 'purchase', 'd474-${n}') RETURNING id`, [card.id]);
  const [a, b, c] = [await add(1), await add(2), await add(3)];
  const row = async (id) => (await (await fetch(`${base}/transactions?account_id=${card.id}`)).json()).rows.find((r) => r.id === id);

  const search = await (await fetch(`${base}/map/places/search?txn=${a.id}&q=durh`)).json();
  assert.ok(search.towns.some((t) => t.city === 'Durham' && t.state === 'NC'), 'towns as you type');

  const res = await send('PUT', `/map/places/${a.id}`, { how: 'town', city: 'Durham', state: 'NC', address: '1 Made Up Rd' });
  const saved = await res.json();
  assert.equal(saved.same_store, 2, 'the two other purchases at #4321');
  const sibling = (await row(b.id)).place;
  assert.deepEqual([sibling.address, sibling.sure, sibling.why], ['1 Made Up Rd', 95, 'same store as one you set']);

  const hist = await (await fetch(`${base}/activity?entity=transaction:${a.id}`)).json();
  const entry = (hist.rows ?? hist).find((e) => e.action === 'transaction.place_set');
  assert.deepEqual(entry.detail.changes.location, { from: 'As the statement says', to: '1 Made Up Rd, Durham, NC' });

  assert.equal((await send('DELETE', `/map/places/${a.id}`)).status, 200);
  assert.notEqual((await row(c.id)).place.why, 'same store as one you set', 'the answer is gone for all');
  assert.equal((await send('DELETE', `/map/places/${a.id}`)).status, 404);
});
