import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lodgingOf, makeHotelFinder } from './lodging.js';

test('a hotel charge: its brand and the town hint, never the booking site\'s address (D458)', () => {
  assert.deepEqual(lodgingOf({ description: 'PRICELN*HOLIDAY INN SA800 CONNECTICUT AVENUE 8007742354 06854 CT USA', category: 'Travel' }), { brand: 'HOLIDAY INN', hint: 'SA', rental: false });
  assert.equal(lodgingOf({ description: 'HOLIDAY INN EXPRESS MACON GA', category: 'Travel' }).brand, 'HOLIDAY INN EXPRESS', 'the longest brand');
  assert.deepEqual(lodgingOf({ description: 'AIRBNB * HMXYZ123 SAN FRANCISCO CA', category: 'Travel' }), { brand: null, hint: null, rental: true });
  assert.equal(lodgingOf({ description: 'TRADER JOES #123 NORCROSS GA', category: 'Groceries' }), null);
  assert.equal(lodgingOf({ description: 'DELTA AIR LINES ATLANTA', category: 'Travel' }), null, 'a flight is not lodging');
});

test('the hotel near the trip, the hinted town first (D458)', () => {
  const find = makeHotelFinder([
    { n: 'Holiday Inn Express Pooler', t: 'Pooler', s: 'GA', x: -81.25, y: 32.12 },
    { n: 'Holiday Inn Savannah Historic District', t: 'Savannah', s: 'GA', a: '1 Bay St', x: -81.09, y: 32.08 },
    { n: 'Holiday Inn Atlanta', t: 'Atlanta', s: 'GA', x: -84.39, y: 33.75 },
    { n: 'Hampton Inn Savannah', t: 'Savannah', s: 'GA', x: -81.1, y: 32.07 },
  ]);
  const pooler = { lat_e6: 32_115_000, lng_e6: -81_247_000 };
  assert.equal(find({ brand: 'HOLIDAY INN', hint: 'SA', near: pooler }).name, 'Holiday Inn Savannah Historic District', 'the "SA" town, though Pooler is nearer');
  assert.equal(find({ brand: 'HOLIDAY INN', hint: null, near: pooler }).name, 'Holiday Inn Express Pooler', 'no hint: the nearest');
  assert.equal(find({ brand: 'HOLIDAY INN', hint: 'SA', near: { lat_e6: 40_000_000, lng_e6: -100_000_000 } }), null, 'none within 80 km');
});
