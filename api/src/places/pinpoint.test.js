import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pinpoint, extraLines, printedStreet, storeNumber, ownedPlaces, locate, fromAnswers } from './pinpoint.js';
import { makeStoreFinder } from './stores.js';

// Made-up stores in a real Census town, so townPlace finds it (D473).
const at = (x, y) => ({ x, y });
const stores = makeStoreFinder([
  { n: 'Grocer Jim', p: '+19725550101', a: '100 Main St', t: 'Irving', s: 'TX', ...at(-96.95, 32.81) },
  { n: 'Taco Barn', a: '1 Elm St', t: 'Irving', s: 'TX', ...at(-96.94, 32.82) },
  { n: 'Taco Barn', a: '2 Oak St', t: 'Irving', s: 'TX', ...at(-96.96, 32.80) },
  { n: 'Spice Bowl', a: '3 Pine St', t: 'Irving', s: 'TX', ...at(-96.95, 32.82) },
]);
const irving = { online: false, town: 'Irving', state: 'TX', store: null };

test('the owner wins at 100%, with the address they typed', () => {
  assert.deepEqual(pinpoint({ place_address: '9 Own Rd' }, { ...irving, edited: true }, stores),
    { address: '9 Own Rd', sure: 100, why: 'set by you' });
});

test("the store's phone on an Amex continuation line pins it at 95%", () => {
  const r = pinpoint({ merchant: 'Grocer Jim', description: 'GROCER JIM IRVING TX', raw_text: 'GROCER JIM IRVING TX 01/02/25 $5.00\n+19725550101' }, irving, stores);
  assert.deepEqual(r, { address: '100 Main St', sure: 95, why: "store's phone on the statement", lat_e6: 32_810_000, lng_e6: -96_950_000 });
});

test('the only store of the name in town is 80%, one of two is 35%', () => {
  assert.equal(pinpoint({ merchant: 'Spice Bowl', description: 'SPICE BOWL IRVING TX' }, irving, stores).sure, 80);
  const two = pinpoint({ merchant: 'Taco Barn', description: 'TACO BARN IRVING TX' }, irving, stores);
  assert.equal(two.sure, 35);
  assert.equal(two.why, 'nearest of 2 in Irving');
});

test('a looked-up store number gives its address at 90%', () => {
  const known = { 'taco barn|#12': { town: 'Irving', state: 'TX', address: '2 Oak St', source: 'tacobarn.com' } };
  const r = pinpoint({ merchant: 'Taco Barn', description: 'TACO BARN #12 IRVING TX' }, { ...irving, store: '12' }, stores, known);
  assert.deepEqual(r, { address: '2 Oak St', town: 'Irving', state: 'TX', sure: 90, why: 'looked up (tacobarn.com)' });
  // Without "#", in the next town over, at the sureness it was filed with.
  const near = { 'taco barn|#77': { town: 'Grand Prairie', state: 'TX', address: '9 Far Rd', sure: 80 } };
  assert.equal(pinpoint({ merchant: 'Taco Barn', description: 'TACO BARN 77 IRVING TX' }, irving, stores, near).town, 'Grand Prairie');
});

test('no store found: the printed town at 85%, a state alone at 20%', () => {
  assert.equal(pinpoint({ merchant: 'Nobody', description: 'NOBODY IRVING TX' }, irving, stores).sure, 85);
  assert.equal(pinpoint({ merchant: 'X', description: 'X #4 TX' }, { online: false, town: null, state: 'TX', store: '4' }, stores).sure, 20);
});

test('continuation phones only, never the first line', () => {
  assert.equal(extraLines('A 9725550101 TX\n+19725550101\nMERCHANDISE'), '9725550101');
});

test('a street printed on the line is the address, even when no store there is known', () => {
  assert.equal(printedStreet('SPICE BOWL LLC 1200 MAPLE GROVE RD MAPLETON 30001 GA'), '1200 Maple Grove Rd');
  assert.equal(printedStreet('SPI*CITY POWER 40 S ELM ST MAPLETON 30001 GA USA'), '40 S Elm St');
  assert.equal(printedStreet('BIG BOX #1234 IRVING TX'), null);
  assert.equal(printedStreet('BIG BOX MAPLETON 441 16TH ST NW MAPLETON 30001 GA'), '441 16th St NW');
  assert.equal(printedStreet('CORNER SHOP 12 205 DOGWOOD TREE LAN MAPLETON 30001 GA'), '205 Dogwood Tree Ln');
  const r = pinpoint({ merchant: 'Nobody', description: 'NOBODY 12 ELM ST IRVING TX' }, irving, stores);
  assert.deepEqual(r, { address: '12 Elm St', sure: 90, why: 'street on the statement' });
});

test('store numbers with or without #, never a phone', () => {
  assert.equal(storeNumber('BIG BOX #1234 IRVING TX'), '1234');
  assert.equal(storeNumber('AplPay 7-ELEVEN 12345 00071234501 IRVING TX'), '12345');
  assert.equal(storeNumber('H&M0123 0000 IRVING TX'), '123');
  assert.equal(storeNumber('TACO BARN ONLINE 949-555-4000 CA'), null);
});

test("one answer covers the store's other purchases: by number at 95, by merchant and town at 80 (D474)", () => {
  const owned = ownedPlaces([
    { merchant: 'Taco Barn', description: 'TACO BARN #12 IRVING TX', city: 'Irving', state: 'TX', address: '2 Oak St' },
    { merchant: 'Spice Bowl', description: 'SPICE BOWL IRVING TX', city: 'Irving', state: 'TX', address: '3 Pine St' },
  ]);
  const same = pinpoint({ merchant: 'Taco Barn', description: 'TACO BARN #12 IRVING TX' }, { ...irving, store: '12' }, stores, {}, owned);
  assert.deepEqual([same.address, same.sure], ['2 Oak St', 95]);
  // Another Taco Barn number: not that store.
  assert.notEqual(pinpoint({ merchant: 'Taco Barn', description: 'TACO BARN #13 IRVING TX' }, { ...irving, store: '13' }, stores, {}, owned).address, '2 Oak St');
  const town = pinpoint({ merchant: 'Spice Bowl', description: 'SPICE BOWL IRVING TX' }, irving, stores, {}, owned);
  assert.deepEqual([town.address, town.sure], ['3 Pine St', 80]);
});

test('a store number in a branch name in the map data pins it (D474)', () => {
  const numbered = makeStoreFinder([
    { n: 'GROCER JIM #885', b: 'Grocer Jim', a: '9 Far Rd', t: 'Irving', s: 'TX', ...at(-96.90, 32.85) },
    { n: 'Grocer Jim', b: 'Grocer Jim', a: '1 Near Rd', t: 'Irving', s: 'TX', ...at(-96.95, 32.81) },
  ]);
  const r = pinpoint({ merchant: 'Grocer Jim', description: 'GROCER JIM #0885 IRVING TX' }, { ...irving, store: '885' }, numbered);
  assert.deepEqual([r.address, r.sure], ['9 Far Rd', 95]);
});

test('the Map gets a spot for every answer: the store, a looked-up address, else the town (D475)', () => {
  const known = { 'taco barn|#12': { town: 'Irving', state: 'TX', address: '2 Oak St' } };
  const looked = locate({ merchant: 'Taco Barn', description: 'TACO BARN #12 IRVING TX' }, { ...irving, store: '12' }, stores, known);
  assert.deepEqual([looked.lat_e6, looked.lng_e6, looked.spot], [32_800_000, -96_960_000, 'address']);
  const phone = locate({ merchant: 'Grocer Jim', description: 'GROCER JIM 972-555-0101 IRVING TX' }, irving, stores);
  assert.equal(phone.spot, 'store');
  const town = locate({ merchant: 'Nobody', description: 'NOBODY IRVING TX' }, irving, stores);
  assert.equal(town.spot, 'town');
  // The answers alone, as the list and Where filter use them: a looked-up store in the next town over.
  const next = { 'taco barn|#77': { town: 'Grand Prairie', state: 'TX', address: '9 Far Rd' } };
  assert.equal(fromAnswers({ merchant: 'Taco Barn', description: 'TACO BARN 77 IRVING TX' }, irving, next).town, 'Grand Prairie');
  assert.equal(fromAnswers({ merchant: 'Nobody', description: 'NOBODY IRVING TX' }, irving), null);
});
