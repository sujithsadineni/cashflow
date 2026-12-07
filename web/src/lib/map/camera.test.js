import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepCamera, headingBetween, zoomForSpeed } from './camera.js';

const run = (cam, target, seconds, dt = 1 / 30) => { const seen = [cam]; for (let t = 0; t < seconds; t += dt) seen.push(cam = stepCamera(cam, target, dt)); return seen; };

test('it eases to a nearby target and stays there', () => {
  const start = { center: [-97.04, 32.9], zoom: 16, pitch: 60, bearing: 0 };
  const target = { center: [-97.039, 32.901], zoom: 16, pitch: 60, bearing: 30 };
  const end = run(start, target, 4).at(-1);
  assert.ok(Math.abs(end.center[0] - target.center[0]) < 1e-5 && Math.abs(end.center[1] - target.center[1]) < 1e-5);
  assert.ok(Math.abs(end.bearing - 30) < 0.5);
  assert.ok(Math.abs(end.zoom - 16) < 1e-6, 'no pulling back for a short move');
});

test('far away: it pulls back first, pans, and comes back in (D456)', () => {
  const atlanta = { center: [-84.43, 33.64], zoom: 16, pitch: 60, bearing: 0 };
  const dallas = { center: [-97.04, 32.9], zoom: 16, pitch: 60, bearing: 0 };
  const seen = run(atlanta, dallas, 12);
  const lowest = Math.min(...seen.map((c) => c.zoom));
  assert.ok(lowest < 9, `pulled back to country scale: ${lowest.toFixed(1)}`);
  const lowAt = seen.findIndex((c) => c.zoom === lowest);
  assert.ok(lowAt > 0 && lowAt < seen.length - 1);
  assert.ok(seen.at(-1).zoom > 15.5, 'and came back in');
  assert.ok(Math.abs(seen.at(-1).center[0] - dallas.center[0]) < 0.01);
});

test('it turns the short way round, and a heading is clockwise from north', () => {
  const end = stepCamera({ center: [0, 0], zoom: 10, pitch: 0, bearing: 350 }, { center: [0, 0], zoom: 10, pitch: 0, bearing: 10 }, 0.1);
  assert.ok(end.bearing > 350 || end.bearing < 10, `went through north: ${end.bearing}`);
  assert.equal(Math.round(headingBetween([0, 0], [1, 0])), 90, 'east');
  assert.equal(Math.round(headingBetween([0, 0], [0, -1])), 180, 'south');
});

test('following a fast car: the centre stays on it; a jump still pulls back (D456)', () => {
  const cam = { center: [-97.04, 32.9], zoom: 16, pitch: 62, bearing: 0 };
  const near = stepCamera(cam, { center: [-97.038, 32.901], zoom: 16, pitch: 62, bearing: 0 }, 1 / 30, { track: true });
  assert.deepEqual(near.center.map((v) => +v.toFixed(6)), [-97.038, 32.901], 'locked on, no lag');
  const far = stepCamera(cam, { center: [-84.43, 33.64], zoom: 16, pitch: 62, bearing: 0 }, 1 / 30, { track: true });
  assert.ok(far.zoom < 16 && Math.abs(far.center[0] + 97.04) < 1, 'a jump across the country is still eased');
});

test('the faster the car, the farther out; standing still, no limit', () => {
  const street = zoomForSpeed(15, 34, 800), highway = zoomForSpeed(300, 34, 800);
  assert.ok(highway < street - 3, `${highway.toFixed(1)} vs ${street.toFixed(1)}`);
  assert.equal(zoomForSpeed(0, 34, 800), Infinity);
});

test('locked: always on the target, however far (a plane, D461)', () => {
  const cam = { center: [-84.4, 33.6], zoom: 13, pitch: 55, bearing: 0 };
  const next = stepCamera(cam, { center: [-90, 33], zoom: 6, pitch: 45, bearing: 270 }, 1 / 30, { lock: true });
  assert.deepEqual(next.center.map((v) => +v.toFixed(6)), [-90, 33]);
  assert.ok(next.zoom < 13, 'and pulling back at the same time');
});
