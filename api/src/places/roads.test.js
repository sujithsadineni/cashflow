import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRouter, preferStreets } from './roads.js';

// A made-up network in 1e-5 degrees near (lng -84.0, lat 34.0):
//   0 ──slow street── 1
//   │                  │
//   2 ══fast highway══ 3     the highway is longer but quicker, so 0 → 1 goes 0-2-3-1
const X = -8_400_000, Y = 3_400_000;
const nodes = [X, Y, X + 1000, Y, X, Y - 300, X + 1000, Y - 300];
const edges = [
  0, 1, 1000, 400, // metres, seconds: a slow direct street
  0, 2, 300, 20,
  2, 3, 1000, 40,
  3, 1, 300, 20,
];
const shapes = [[], [], [X + 500, Y - 320], []]; // the highway bends once
const route = makeRouter({ nodes, edges, shapes });
const at = (dx, dy) => ({ lng_e6: (X + dx) * 10, lat_e6: (Y + dy) * 10 });

test('the fastest way, not the shortest, with each road\'s shape the right way round', () => {
  const r = route(at(5, 5), at(995, -5));
  assert.equal(r.seconds, 80);
  assert.equal(r.metres, 1600);
  assert.deepEqual(r.path, [X, Y, X, Y - 300, X + 500, Y - 320, X + 1000, Y - 300, X + 1000, Y]);
  const back = route(at(995, -5), at(5, 5));
  assert.deepEqual(back.path, [X + 1000, Y, X + 1000, Y - 300, X + 500, Y - 320, X, Y - 300, X, Y], 'the bend reversed');
});

test('the same point, and a point far from any road', () => {
  assert.deepEqual(route(at(0, 0), at(1, 1)).path, [X, Y]);
  assert.equal(route(at(0, 0), at(50_000, 0)), null, 'half a degree away: no road to snap to');
});

test('a one-way road is driven only its own way (D467)', () => {
  // The highway one-way eastbound (2 → 3): 0 → 1 still takes it; 1 → 0 must use the slow street.
  const oneWay = makeRouter({ nodes, edges, shapes, oneway: [0, 0, 1, 0] });
  assert.equal(oneWay(at(5, 5), at(995, -5)).seconds, 80);
  assert.equal(oneWay(at(995, -5), at(5, 5)).seconds, 400);
  const westbound = makeRouter({ nodes, edges, shapes, oneway: [0, 0, -1, 0] });
  assert.equal(westbound(at(995, -5), at(5, 5)).seconds, 80);
});

test('inside the streets\' box the streets route; outside, or when they find nothing, the other (D467)', () => {
  const near = Object.assign(() => ({ by: 'streets' }), { box: [-84.1, 33.9, -83.9, 34.1] });
  const far = () => ({ by: 'tiger' });
  const r = preferStreets(near, far);
  const p = (lng, lat) => ({ lng_e6: lng * 1e6, lat_e6: lat * 1e6 });
  assert.equal(r(p(-84, 34), p(-84.05, 34.05)).by, 'streets');
  assert.equal(r(p(-84, 34), p(-80, 35)).by, 'tiger');
  assert.equal(preferStreets(Object.assign(() => null, { box: near.box }), far)(p(-84, 34), p(-84, 34)).by, 'tiger');
  assert.equal(preferStreets(null, far), far);
});
