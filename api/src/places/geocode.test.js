import { test } from 'node:test';
import assert from 'node:assert/strict';
import { streetName, parseAddress, placeHouse } from './geocode.js';

// Made-up streets and addresses (D452).
const oak = { name: 'Oak Hollow Dr', lfrom: 101, lto: 199, rfrom: 100, rto: 198, zipl: '30000', zipr: '30000', coords: [[-84.0, 34.0], [-84.0, 34.01]] };
const elm = { name: 'Elm St', lfrom: 101, lto: 199, rfrom: 100, rto: 198, zipl: '30000', zipr: '30000', coords: [[-84.1, 34.0], [-84.1, 34.01]] };

test('addresses read the same however they are spelled', () => {
  assert.equal(streetName('Oak Hollow Drive'), 'OAK HOLLOW DR');
  assert.deepEqual(parseAddress('150 OAK HOLLOW DR APT 12, SOMEWHERE, GA 30000'), { number: 150, street: 'OAK HOLLOW DR', zip: '30000' });
  assert.deepEqual(parseAddress('150 Oak Hollow Drive, Apt 12, Somewhere, GA 30000'), { number: 150, street: 'OAK HOLLOW DR', zip: '30000' });
  assert.equal(parseAddress('PO BOX 5, SOMEWHERE, GA 30000'), null);
});

test('a house lands along its block, on its side of the street', () => {
  const odd = placeHouse(parseAddress('151 Oak Hollow Dr, Somewhere, GA 30000'), [elm, oak]);
  assert.equal(odd.street, 'Oak Hollow Dr');
  assert.ok(Math.abs(odd.lat_e6 - 34_005_000) < 200, `about halfway up: ${odd.lat_e6}`);
  assert.ok(odd.lng_e6 < -84_000_000, 'odd numbers on the left (west) of a street drawn north');
  const even = placeHouse(parseAddress('150 Oak Hollow Dr, Somewhere, GA 30000'), [oak]);
  assert.ok(even.lng_e6 > -84_000_000, 'even on the right');
});

test('a typo still finds its street; another street, ZIP or number doesn\'t', () => {
  assert.ok(placeHouse(parseAddress('151 OAK HOLOW DR, SOMEWHERE, GA 30000'), [oak]));
  assert.equal(placeHouse(parseAddress('151 Maple Ave, Somewhere, GA 30000'), [oak]), null);
  assert.equal(placeHouse(parseAddress('151 Oak Hollow Dr, Somewhere, GA 39999'), [oak]), null);
  assert.equal(placeHouse(parseAddress('251 Oak Hollow Dr, Somewhere, GA 30000'), [oak]), null);
});

test("a house newer than the Census ranges is found among the address points (D478)", async () => {
  const { pointHouse } = await import('./geocode.js');
  const points = [
    { number: '412', street: 'Prairie Wind Lane', postcode: '30000', x: -84.01, y: 34.02 },
    { number: '412', street: 'Prairie Rose Lane', postcode: '30000', x: -84.03, y: 34.04 },
    { number: '414', street: 'Prairie Wind Lane', postcode: '30000', x: -84.0101, y: 34.0201 },
  ];
  const addr = parseAddress('412 PRAIRIE WIND LN, SOMEWHERE, TX 30000');
  assert.deepEqual(pointHouse(addr, points), { lat_e6: 34_020_000, lng_e6: -84_010_000, street: 'Prairie Wind Lane', how: 'point' });
  assert.equal(pointHouse(parseAddress('412 PRAIRIE WIND LN, SOMEWHERE, TX 39999'), points), null, 'another ZIP');
  assert.equal(pointHouse(parseAddress('999 PRAIRIE WIND LN, SOMEWHERE, TX 30000'), points), null, 'no such number');
});
