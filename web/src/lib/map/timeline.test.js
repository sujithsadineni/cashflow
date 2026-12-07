import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitBox, legPlan, monthPlan, frameAt, driven, legTime, flightTime, CAMERA_S, STOP_S, AIRPORT_S } from './timeline.js';

const home = { x: 0, y: 0 }, a = { x: 10, y: 0 }, b = { x: 10, y: 10 }, far = { x: 400, y: 0 };
const drive = (from, to, road = null) => ({ kind: 'drive', from, to, road });
const close = (x, y) => Math.abs(x - y) < 1e-9;

test('a box that fits the points, padded, in the map\'s shape, never too small', () => {
  const box = fitBox([home, a]);
  assert.ok(box.x < 0 && box.x + box.w > 10);
  assert.ok(Math.abs(box.w / box.h - 975 / 610) < 1e-9);
  assert.equal(fitBox([home]).w, 6, 'one point: the smallest box');
  assert.equal(fitBox([null]), null);
});

test('a day from its route: camera, drives, a wait at each stop', () => {
  const plan = legPlan([drive(home, a), { kind: 'stop', i: 0 }, drive(a, b), { kind: 'stop', i: 1 }, drive(b, home)], [a, b]);
  assert.deepEqual(plan.map((p) => p.kind), ['drive', 'stop', 'drive', 'stop', 'drive']);
  assert.equal(plan[0].start, CAMERA_S);
  assert.ok(close(plan[1].end - plan[1].start, STOP_S));
  assert.equal(plan.at(-1).to, home);
  assert.deepEqual(legPlan([{ kind: 'stop', i: 0 }, { kind: 'stop', i: 1 }], [a, null]).map((p) => p.kind), ['stop'], 'a stop off the map is left out');
});

test('by air: drive to the airport, wait, fly, wait, drive on (D455)', () => {
  const atl = { x: 1, y: 1 }, dfw = { x: 399, y: 1 };
  const plan = legPlan([drive(home, atl), { kind: 'airport', at: atl, code: 'ATL' }, { kind: 'fly', from: atl, to: dfw }, { kind: 'airport', at: dfw, code: 'DFW' }, drive(dfw, far), { kind: 'stop', i: 0 }], [far]);
  assert.deepEqual(plan.map((p) => p.code ?? p.kind), ['drive', 'ATL', 'fly', 'DFW', 'drive', 'stop']);
  assert.ok(close(plan[1].end - plan[1].start, AIRPORT_S));
  assert.ok(close(plan[2].end - plan[2].start, flightTime(398)));
  const day = { legs: [{ person_id: 1, pieces: plan, stops: [far] }], length: plan.at(-1).end, box: null };
  const boarding = frameAt(day, plan[1].start + 0.1).cars[0];
  assert.deepEqual([boarding.flying, boarding.flight.alt, boarding.flight.k], [true, 0, 0], 'the plane on the ground at ATL');
  const mid = frameAt(day, (plan[2].start + plan[2].end) / 2).cars[0];
  assert.ok(mid.flying && mid.flight.alt > 0.99 && close(mid.flight.k, 0.5), 'high in the middle of the flight');
  assert.ok(mid.y < 1, 'the flat map\'s arc bows up');
  const landed = frameAt(day, plan[3].start + 0.1).cars[0];
  assert.deepEqual([landed.flight.alt, landed.flight.k], [0, 1], 'down at DFW');
});

test('paced to be watched: farther drives and flights take longer, gently (D452, D455)', () => {
  assert.equal(legTime(0), 2);
  assert.ok(legTime(5 / 2.9) > 4 && legTime(5 / 2.9) < 5.5, 'five miles: ~4.5 s');
  assert.equal(legTime(400 / 2.9), 14, 'a long drive is capped');
  assert.ok(flightTime(730 / 2.9) > 7.5 && flightTime(730 / 2.9) < 8.5, 'Atlanta to Dallas: ~8 s');
});

test('the month: legs from their routes, cars where the plan says', () => {
  const month = { days: [{ date: '2026-09-01', legs: [{ person_id: 1, start: { pt: home }, end: { pt: home }, stops: [{ pt: a }], route: [drive(home, a), { kind: 'stop', i: 0 }, drive(a, home)] }] }] };
  const [day] = monthPlan(month);
  const start = frameAt(day, 0, { x: 0, y: 0, w: 975, h: 610 });
  assert.equal(start.box.w, 975, 'the camera starts where it was');
  assert.deepEqual([start.cars[0].x, start.cars[0].y], [0, 0]);
  const atStop = frameAt(day, day.legs[0].pieces[1].start + 0.1);
  assert.deepEqual([atStop.cars[0].x, atStop.cars[0].y, atStop.cars[0].visited], [10, 0, 1]);
  const end = frameAt(day, day.length + 1);
  assert.deepEqual([end.done, end.cars[0].x, end.cars[0].y], [true, 0, 0], 'home again');
});

test('a drive with a road follows it, facing the way it goes; the trail grows behind the car', () => {
  const bend = [{ x: 0, y: 10 }];
  const pieces = legPlan([drive(home, b, bend), { kind: 'stop', i: 0 }, drive(b, home)], [b]);
  assert.equal(pieces[0].way.len, 20, 'up 10, then across 10');
  const plan = { legs: [{ person_id: 1, pieces, stops: [b] }], length: 99, box: null };
  const d = pieces[0];
  const half = frameAt(plan, d.start + (d.end - d.start) / 2);
  assert.deepEqual([Math.round(half.cars[0].x), Math.round(half.cars[0].y)], [0, 10], 'halfway is the bend');
  assert.equal(Math.round(frameAt(plan, d.start + (d.end - d.start) * 0.2).cars[0].angle), 180, 'heading down the first stretch');
  assert.deepEqual(driven(plan.legs[0], 0), []);
  assert.equal(driven(plan.legs[0], 999).length, 2, 'the day done: both drives');
});

test('the plane rolls down the runway, nose lifting, and rolls out after landing (D462)', () => {
  const atl = { x: 1, y: 1 }, dfw = { x: 399, y: 1 };
  const plan = legPlan([{ kind: 'airport', at: atl, code: 'ATL' }, { kind: 'fly', from: atl, to: dfw }, { kind: 'airport', at: dfw, code: 'DFW' }], []);
  const day = { legs: [{ person_id: 1, pieces: plan, stops: [] }], length: plan.at(-1).end, box: null };
  const at = (piece, f) => frameAt(day, piece.start + (piece.end - piece.start) * f).cars[0].flight;
  const [board, fly, land] = plan;
  assert.ok(at(board, 0.1).roll < at(board, 0.9).roll && at(board, 0.9).roll <= 0, 'rolling forward to the runway\'s end');
  assert.ok(at(board, 0.9).nose > at(board, 0.1).nose, 'the nose lifting');
  assert.ok(at(fly, 0.1).nose > 0 && at(fly, 0.9).nose < 0, 'nose up climbing, down descending');
  assert.ok(at(land, 0.1).roll < at(land, 0.9).roll && at(land, 0.9).roll > 0, 'rolling out past the touchdown');
});

test('leaving a space (D469): backs out facing the space, creeps through the lot, then the road\'s pace', () => {
  // A drive east along y = 0, 0.2 units (~0.6 mi): 10 points backing out, 30 in the lot.
  const road = Array.from({ length: 101 }, (_, i) => ({ x: i * 0.002, y: 0 }));
  const route = [{ kind: 'drive', from: road[0], to: road.at(-1), road, back: 10, lot: [30, 0] }];
  const [drive] = legPlan(route, []);
  const day = { legs: [{ person_id: 1, pieces: [drive], stops: [] }], box: { x: 0, y: 0, w: 1, h: 1 }, length: drive.end };
  const at = (t) => frameAt(day, t, null).cars[0];
  const first = at(CAMERA_S + 0.3);
  assert.ok(first.reverse && first.lot, 'reversing, in the lot');
  assert.ok(Math.abs(first.angle - 270) < 1, `facing back the other way (${first.angle})`);
  const later = at(drive.end - 0.2);
  assert.ok(!later.reverse && !later.lot && Math.abs(later.angle - 90) < 1, 'on the road, facing ahead');
  // The lot's 30 points (0.06 units) take far longer than their share of the drive.
  const lotLeft = [...Array(200)].map((_, i) => CAMERA_S + (i / 200) * (drive.end - CAMERA_S)).find((t) => !at(t).lot);
  assert.ok((lotLeft - CAMERA_S) / (drive.end - CAMERA_S) > 0.3, 'the lot is slow');
});

test('reversing then driving off: no facing about at the change (D475)', () => {
  // Backs 5 m one way, stops, drives off the other way: the car faces the same way throughout.
  const u = 1 / (2.9 * 1609.344); // a metre in map units
  const road = [
    ...Array.from({ length: 11 }, (_, i) => ({ x: 0.3, y: 0.3 + i * 0.5 * u })), // reverse: 5 m "down"
    ...Array.from({ length: 40 }, (_, i) => ({ x: 0.3, y: 0.3 + 5 * u - (i + 1) * 2 * u })), // forward: back "up" and on
  ];
  const route = [{ kind: 'drive', from: road[0], to: road.at(-1), road, back: 11, lot: [50, 0] }];
  const [drive] = legPlan(route, []);
  const day = { legs: [{ person_id: 1, pieces: [drive], stops: [] }], box: { x: 0, y: 0, w: 1, h: 1 }, length: drive.end };
  const frames = [...Array(400)].map((_, i) => frameAt(day, CAMERA_S + 0.05 + (i / 400) * (drive.end - CAMERA_S - 0.1), null).cars[0]);
  let worst = 0;
  for (let i = 1; i < frames.length; i++) {
    const turn = Math.abs(((frames[i].angle - frames[i - 1].angle + 540) % 360) - 180);
    worst = Math.max(worst, turn);
  }
  assert.ok(frames.some((f) => f.reverse) && frames.some((f) => !f.reverse), 'it reverses, then drives');
  assert.ok(worst < 20, `the car never swings round (worst ${worst.toFixed(0)}° between frames)`);
});

test('parked: square in the space, not along the turn into it (D477)', () => {
  // Along the lane east, a quarter turn of 4.5 m north into a space, its last 1.4 m straight north.
  const u = 1 / (2.9 * 1609.344);
  const lane = Array.from({ length: 101 }, (_, i) => ({ x: 0.3 + i * 10 * u, y: 0.3 })); // 1 km: a real drive's length
  const c = { x: 0.3 + 1000 * u, y: 0.3 - 4.5 * u }; // y grows down the screen: north is −y
  const turn = Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * (Math.PI / 2); return { x: c.x + 4.5 * u * Math.sin(a), y: c.y + 4.5 * u * Math.cos(a) }; });
  const end = { x: turn.at(-1).x, y: turn.at(-1).y - 1.4 * u };
  const road = [...lane, ...turn, end];
  const route = [{ kind: 'drive', from: road[0], to: end, road, back: 0, lot: [0, 12] }, { kind: 'stop', i: 0 }];
  const pieces = legPlan(route, [{}]);
  const day = { legs: [{ person_id: 1, pieces, stops: [{}] }], box: { x: 0, y: 0, w: 1, h: 1 }, length: pieces.at(-1).end };
  const parked = frameAt(day, pieces.at(-1).start + 0.5, null).cars[0];
  const off = Math.abs(((parked.angle - 0 + 540) % 360) - 180); // the space points north: 0°
  assert.ok(off < 2, `facing straight into the space (${parked.angle.toFixed(1)}°, ${off.toFixed(1)}° off)`);
});
