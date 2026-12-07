import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeOf } from './where.js';
import { ownedPlaces } from './pinpoint.js';

// One place for every screen (D475): made-up merchants in real Census towns.
test('a town the bank cut short becomes the real one, for the list and the Map alike', () => {
  const p = placeOf({ merchant: 'Jet Ski Hut', description: 'JET SKI HUT 12 OCEAN AVE VIRGINIA BEAC23451 VA USA' }, null, new Map(), {}, null);
  assert.deepEqual([p.town, p.state, p.label], ['Virginia Beach', 'VA', 'Virginia Beach, VA']);
});

test("an answer for the same store names the town of a line that printed none", () => {
  const owned = ownedPlaces([{ merchant: 'Big Box', description: 'BIG BOX #4321 DURHAM NC', city: 'Durham', state: 'NC', address: '1 Made Up Rd' }]);
  const p = placeOf({ merchant: 'Big Box', description: 'BIG BOX #4321 NC' }, null, owned, {}, null);
  assert.deepEqual([p.town, p.state], ['Durham', 'NC']);
});

test('the owner and online stay as they are', () => {
  const mine = placeOf({ merchant: 'X', description: 'X IRVING TX', place_how: 'town', place_city: 'Dallas', place_state: 'TX' }, null, new Map(), {}, null);
  assert.equal(mine.town, 'Dallas');
  assert.equal(placeOf({ merchant: 'Shop', description: 'WWW SHOP COM 800-555-0100 WA' }, null, new Map(), {}, null).online, true);
});
