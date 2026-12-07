import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stallBox, parkedCars } from './parking.js';

test('a space is a 2.7 × 5.4 m box around its middle, long side the way in (D465)', () => {
  const ring = stallBox([0, 0, 90]); // facing east
  const xs = ring.map((p) => p[0] * 111_320), ys = ring.map((p) => p[1] * 111_320);
  assert.equal(ring.length, 5);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 5.4) < 0.01 && Math.abs(Math.max(...ys) - Math.min(...ys) - 2.7) < 0.01);
});

test('parked cars: the same for a day, never in the home\'s own space, about half full', () => {
  const stalls = Array.from({ length: 60 }, (_, i) => [i / 1e4, 0, 90]);
  const scenes = [{ stalls, mine: [7] }];
  const a = parkedCars(scenes, '2026-11-01', 100), b = parkedCars(scenes, '2026-11-01', 100), c = parkedCars(scenes, '2026-11-02', 100);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.ok(!a.some((car) => car.lngLat[0] === 7 / 1e4));
  assert.ok(a.length > 15 && a.length < 45, `${a.length}`);
  assert.equal(parkedCars(scenes, '2026-11-01', 5).length, 5);
});
