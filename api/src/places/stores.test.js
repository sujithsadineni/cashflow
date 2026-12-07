import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameWords, phoneIn, streetIn, makeStoreFinder } from './stores.js';

// Made-up stores near a made-up town (D454).
const town = { city: 'Mapleton', state: 'GA', lat_e6: 34_000_000, lng_e6: -84_000_000 };
const stores = [
  { n: "Grocer Jim's", b: "Grocer Jim's", p: '+17705550101', a: '100 Main St', t: 'Mapleton', x: -84.01, y: 34.01 },
  { n: "Grocer Jim's", b: "Grocer Jim's", p: '+17705550199', a: '900 Far Rd', t: 'Elsewhere', x: -84.2, y: 34.2 },
  { n: 'Spice Bowl Indian Kitchen', p: null, a: '1200 Maple Rd', t: 'Mapleton', x: -84.02, y: 34.0 },
  { n: 'Spice Bowl Indian Kitchen', p: null, a: '12 Other Rd', t: 'Mapleton', x: -84.0, y: 34.03 },
  { n: 'Big Box Wholesale', b: 'Big Box', p: '+17705550142', a: '1 Warehouse Way', t: 'Nextdoor', x: -84.05, y: 33.98 },
];
const find = makeStoreFinder(stores);
const at = (r) => r && `${r.how}:${r.address}`;

test('the parts of a line that find a store', () => {
  assert.deepEqual(nameWords("Grocer Jim's #123 LLC"), ['GROCER', 'JIMS']);
  assert.equal(phoneIn('BIG BOX WHSE #0187 770-555-0142 GA'), '7705550142');
  assert.equal(phoneIn('COFFEE 800-782-7282 WA'), null, 'toll-free is a head office');
  assert.deepEqual(streetIn('SPICE BOWL LLC 1200 MAPLE RD MAPLETON 30000 GA'), { number: '1200', street: 'MAPLE' });
});

test('a store by its phone, its street address, or its name in town', () => {
  assert.equal(at(find({ merchant: 'Big Box', description: 'BIG BOX WHSE #0187 770-555-0142 GA', town })), 'phone:1 Warehouse Way');
  assert.equal(at(find({ merchant: 'Spice Bowl', description: 'SPICE BOWL LLC 1200 MAPLE RD MAPLETON 30000 GA', town })), 'address:1200 Maple Rd');
  assert.equal(at(find({ merchant: "Grocer Jim's", description: "GROCER JIM'S #123 MAPLETON GA", town })), 'name:100 Main St', 'the one in its own town');
  assert.equal(find({ merchant: 'Nowhere Diner', description: 'NOWHERE DINER MAPLETON GA', town }), null);
  assert.equal(find({ merchant: "Grocer Jim's", description: 'x', town: null }), null);
});

test('the plainest name wins over a department of the same store (D454)', () => {
  const f = makeStoreFinder([
    { n: 'Big Mart Vision & Glasses', a: '2635 Hill Rd', t: 'Mapleton', x: -84.0, y: 34.001 },
    { n: 'Big Mart', a: '2635 Hill Rd', t: 'Mapleton', x: -84.0, y: 34.002 },
  ]);
  assert.equal(f({ merchant: 'Big Mart', description: 'BIG MART MAPLETON GA', town }).name, 'Big Mart');
});

test('a street spelled out ("Lane") is a street too (D459)', () => {
  assert.deepEqual(streetIn('MELLOW MUSHROOM POOLER50 Cinema Lane ST SIMONS ISL31522 GA'), { number: '50', street: 'CINEMA' });
});

test('by name alone, every word of the merchant\'s name (D459)', () => {
  const f = makeStoreFinder([{ n: 'Career Services at Georgia State University', a: '1 Park Pl', t: 'Mapleton', x: -84.0, y: 34.0 }]);
  assert.equal(f({ merchant: 'Georgia State Parks', description: 'GA STATE PARKS MAPLETON GA', town }), null);
});

test('a line with no town finds its store by the store\'s own phone, if the name agrees (D472)', () => {
  const ga = makeStoreFinder(stores.map((s) => ({ ...s, s: 'GA' })));
  const hit = ga.byPhone({ merchant: "Grocer Jim's", description: "GROCER JIMS #0042 770-555-0101 GA" });
  assert.deepEqual([hit.how, hit.address, hit.city, hit.state], ['phone', '100 Main St', 'Mapleton', 'GA']);
  assert.equal(ga.byPhone({ merchant: 'Other Shop', description: 'OTHER SHOP 770-555-0101 GA' }), null, 'another name at that number: no');
  assert.equal(ga.byPhone({ merchant: "Grocer Jim's", description: "GROCER JIMS 770-555-0101 TX" }), null, 'another state: no');
  assert.equal(ga.byPhone({ merchant: "Grocer Jim's", description: 'GROCER JIMS ONLINE' }), null, 'no phone: no');
});
