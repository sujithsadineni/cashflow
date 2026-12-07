/**
 * The ground around a home (D465): spaces laid along a drive, not on buildings or other roads;
 * a drive that ends at home parks in the space by the door, through the complex's own lane.
 * Made-up streets near 0°N 0°E (a degree is 111 km both ways there).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stallsFor, makeArea, parkingFor, withLocal, localGraph } from './local.js';

const m = (x, y) => [x / 111_320, y / 111_320]; // metres east, north → [lng, lat]
// A public street along y = 0, and a 100 m parking lane north from it at x = 0.
const street = { c: 'residential', p: [m(-300, 0), m(0, 0), m(300, 0)] };
const lane = { c: 'parking_aisle', p: [m(0, 0), m(0, 100)] };

test('spaces line both sides of a lane, every 2.7 m, facing away from it, clear of its ends', () => {
  const stalls = stallsFor({ roads: [street, lane], buildings: [] });
  const east = stalls.filter((s) => s.bearing === 90), west = stalls.filter((s) => s.bearing === 270);
  assert.ok(east.length > 25 && east.length === west.length, `${east.length} east, ${west.length} west`);
  for (const s of stalls) {
    const [x, y] = [s.lng * 111_320, s.lat * 111_320];
    assert.ok(Math.abs(Math.abs(x) - 5.9) < 0.01, 'the lane, then half a space');
    assert.ok(y > 6 && y < 95, 'none on the street or at the lane\'s end');
  }
});

test('no space on a building', () => {
  const block = [m(2, 40), m(20, 40), m(20, 60), m(2, 60), m(2, 40)];
  const stalls = stallsFor({ roads: [street, lane], buildings: [block] });
  assert.ok(!stalls.some((s) => s.bearing === 90 && s.lat * 111_320 > 37 && s.lat * 111_320 < 63));
  assert.ok(stalls.some((s) => s.bearing === 270 && Math.abs(s.lat * 111_320 - 50) < 2), 'the other side is still a lot');
});

test('a graph of the drives joins where they meet', () => {
  const g = localGraph([street, lane]);
  const corner = g.nodes.findIndex((v, i) => i % 2 === 0 && v === 0 && g.nodes[i + 1] === 0) / 2;
  assert.equal(g.edges.filter((v, i) => i % 4 < 2 && v === corner).length, 3, 'the corner is one node, on three pieces');
  assert.ok(g.edges.every((v, i) => i % 4 !== 2 || v <= 20), 'pieces of 20 m at most');
});

test('a drive home leaves the street and parks in the space by the door', () => {
  const area = makeArea({ box: [...m(-400, -400), ...m(400, 400)], roads: [street, lane], buildings: [] });
  const home = { lng_e6: Math.round(m(12, 80)[0] * 1e6), lat_e6: Math.round(m(12, 80)[1] * 1e6) };
  const park = parkingFor([area], home);
  assert.equal(park.stall.bearing, 90, 'the space on the house\'s side');
  assert.ok(Math.abs(park.stall.lat * 111_320 - 80) < 2);
  // The public route: along the street from far west to the lane's corner, then (badly) straight up.
  const publicRoute = () => ({ metres: 0, path: [-300, 0, -150, 0, 0, 0, 0, 80].flatMap((v, i) => (i % 2 ? [Math.round(m(0, v)[1] * 1e5)] : [Math.round(m(v, 0)[0] * 1e5)])) });
  const parked = withLocal(publicRoute, [area]);
  const far = { lng_e6: Math.round(m(-300, 0)[0] * 1e6), lat_e6: 0 };
  const { path, metres } = parked(far, home);
  const pts = []; for (let i = 0; i < path.length; i += 2) pts.push([path[i] / 1e5 * 111_320, path[i + 1] / 1e5 * 111_320]);
  assert.ok(Math.abs(pts.at(-1)[0] - 5.9) < 1.2 && Math.abs(pts.at(-1)[1] - 80) < 1.2, 'ends in the space');
  const turn = pts.slice(-10, -1);
  assert.ok(turn.every(([x], i) => i === 0 || x >= turn[i - 1][0] - 0.01), 'the turn swings steadily toward the space');
  const cy = pts.at(-1)[1] - 4.5; // the circle's centre: 4.5 m before the space, 4.5 m across
  assert.ok(Math.abs(turn[0][0]) < 0.3 && Math.abs(turn[0][1] - cy) < 0.3, `a quarter turn of 4.5 m from the lane (${turn[0]})`);
  assert.ok(turn.every(([x, y]) => Math.abs(Math.hypot(x - 4.5, y - cy) - 4.5) < 0.05), 'on the turning circle');
  assert.ok(pts.every(([x, y]) => Math.abs(y) < 1.2 || Math.abs(x) < 6.5), 'on the street or the lane, nowhere else');
  assert.ok(metres > 370 && metres < 400, `${metres} m`);
  // And the other way: out of the space first.
  const leaving = parked(home, far);
  const out = leaving.path;
  assert.ok(Math.abs(out[0] / 1e5 * 111_320 - 5.9) < 1.2, 'leaves from the space');
  // Backing out (D469): the first points are reversed, ending on the lane beyond the space (the
  // car then drives the other way, south, to the street).
  assert.equal(leaving.back, 10, 'the space, then a quarter turn of 9 points');
  const q = [out[18] / 1e5 * 111_320, out[19] / 1e5 * 111_320];
  assert.ok(Math.abs(q[0]) < 0.3 && Math.abs(q[1] - (out[1] / 1e5 * 111_320 + 4.5)) < 0.3, `backed onto the lane 4.5 m north of the space (${q})`);
  assert.ok(leaving.lot[0] > 9 && leaving.lot[1] === 0);
});

test('somewhere with no space near it drives as before', () => {
  const area = makeArea({ box: [...m(-400, -400), ...m(400, 400)], roads: [street, lane], buildings: [] });
  const plain = () => ({ metres: 1, path: [1, 2] });
  const r = withLocal(plain, [area])({ lng_e6: 0, lat_e6: Math.round(m(0, -300)[1] * 1e6) }, { lng_e6: Math.round(m(250, 0)[0] * 1e6), lat_e6: Math.round(m(0, -200)[1] * 1e6) });
  assert.deepEqual(r, { metres: 1, path: [1, 2] });
  assert.equal(withLocal(plain, []), plain);
});

test('backing out never drives back to a point behind the space and turns round (D471)', async () => {
  const { backOut, pullIn } = await import('./local.js');
  const e5 = (x, y) => [x / 111_320 * 1e5, y / 111_320 * 1e5]; // metres → 1e-5 degrees near 0,0
  // The space east of a lane at y = 70; the lane's nearest node is 10 m north (behind); the route goes south.
  const path = [...e5(5.9, 70), ...e5(0, 70), ...e5(0, 80), ...e5(0, 60), ...e5(0, 40), ...e5(0, 0)];
  const { path: out, back } = backOut(path);
  const ys = []; for (let i = 0; i < out.length; i += 2) ys.push(out[i + 1] / 1e5 * 111_320);
  assert.ok(ys[back - 1] > 74 && ys[back - 1] < 75, `backed 4.5 m north of the space, facing south (${ys[back - 1]})`);
  assert.ok(ys.slice(back).every((y, i, a) => i === 0 || y <= a[i - 1] + 0.01), `then only south (${ys.slice(back).map((y) => y.toFixed(1))})`);
  // Arriving the same way: a node just past the space is not driven to.
  const inward = [...e5(0, 0), ...e5(0, 40), ...e5(0, 60), ...e5(0, 80), ...e5(0, 70), ...e5(5.9, 70)];
  const yin = []; const parked = pullIn(inward); for (let i = 0; i < parked.length; i += 2) yin.push(parked[i + 1] / 1e5 * 111_320);
  assert.ok(Math.max(...yin) < 70.5, `never past the space (${Math.max(...yin).toFixed(1)})`);
});

test('a path that runs past a point and comes back loses the spike, not the reverse (D471)', async () => {
  const { unspike } = await import('./local.js');
  const e5 = (x, y) => [x / 111_320 * 1e5, y / 111_320 * 1e5];
  // East to x=100, a 6 m overshoot to 106 and back, then north.
  const p = [...e5(0, 0), ...e5(50, 0), ...e5(100, 0), ...e5(106, 0), ...e5(100, 0.1), ...e5(100, 50)];
  const out = unspike(p);
  const xs = []; for (let i = 0; i < out.length; i += 2) xs.push(Math.round(out[i] / 1e5 * 111_320));
  assert.ok(!xs.includes(106), `the overshoot is gone (${xs})`);
  // Backing out: the first points are left even if they double back.
  const rev = [...e5(5, 0), ...e5(0, 0), ...e5(3, 0), ...e5(50, 0)];
  assert.equal(unspike(rev, 3).length, rev.length);
});

test('backing out and turning in follow the space, not the route, and reverse only while reversing (D475)', async () => {
  const { backOut, pullIn } = await import('./local.js');
  const e5 = (x, y) => [x / 111_320 * 1e5, y / 111_320 * 1e5];
  const M = (p) => { const q = []; for (let i = 0; i < p.length; i += 2) q.push([p[i] / 1e5 * 111_320, p[i + 1] / 1e5 * 111_320]); return q; };
  // A space east of a north–south lane (bearing 90); the route leaves through a crossing aisle
  // going west, 8 m south, as a lot's often does.
  const leaving = [...e5(5.9, 70), ...e5(0, 70), ...e5(0, 62), ...e5(-20, 62), ...e5(-60, 62)];
  const { path, back } = backOut(leaving, 90);
  const q = M(path);
  const head = (i) => Math.atan2(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]);
  // Reversing (0 → back): moving away from the space, i.e. west then curving; the car faces the
  // opposite way. The first stretch after `back` is forward, south along the lane.
  const stop = back - 1; // `back` counts the space twice, as the map does
  assert.ok(Math.abs(q[stop][0]) < 0.3, `stops on the lane's centre (${q[stop]})`);
  assert.ok(Math.cos(head(stop)) < -0.9, 'then drives forward, south, along the lane');
  // The lane runs north–south: the turn's last point is square to the space, not off toward the aisle.
  assert.ok(Math.abs(q[stop][1] - (70 + 4.5)) < 0.3, 'backed out to the north, its back away from the way it goes');
  // Arriving from that aisle: lined up on the lane first, then a quarter turn ending square to the space.
  const arriving = [...e5(-60, 62), ...e5(-20, 62), ...e5(0, 62), ...e5(0, 70), ...e5(5.9, 70)];
  const r = M(pullIn(arriving, 90));
  const last = r.length - 1;
  const inHead = Math.atan2(r[last][0] - r[last - 1][0], r[last][1] - r[last - 1][1]);
  assert.ok(Math.abs(inHead - Math.PI / 2) < 0.05, `straight in, nose first, square to the space (${(inHead * 180 / Math.PI).toFixed(0)}°)`);
  assert.ok(Math.abs(r[last - 1][1] - 70) < 0.05, 'the turn ends in line with the space');
});

test('a standalone house parks on its own driveway; a unit in a complex in its lot (D478)', async () => {
  const { drivewaysFor, standalone } = await import('./local.js');
  // A house 30 m north of a street along y = 0.
  const road = { c: 'residential', p: [m(-200, 0), m(200, 0)] };
  const house = m(10, 30);
  const { stalls, pads } = drivewaysFor({ roads: [road], homes: [house] });
  assert.equal(stalls.length, 2, 'two spaces side by side');
  for (const s of stalls) {
    assert.equal(s.bearing, 0, 'nose to the house, north');
    assert.ok(Math.abs(s.lat * 111_320 - 22) < 0.3, `8 m short of the house (${(s.lat * 111_320).toFixed(1)})`);
    assert.ok(Math.abs(s.foot[1] * 111_320) < 0.3, 'reached from the street');
  }
  assert.ok(Math.abs(Math.abs(stalls[0].lng - stalls[1].lng) * 111_320 - 2.9) < 0.1, '2.9 m apart');
  assert.equal(pads.length, 1);
  // The whole way home: along the street, a quarter turn in, straight up the drive, nose north.
  const area = makeArea({ box: [...m(-400, -400), ...m(400, 400)], roads: [road], buildings: [], homes: [{ p: house, unit: false }] });
  const publicRoute = () => ({ metres: 0, path: [-300, 0, -150, 0, 0, 0].flatMap((v, i) => (i % 2 ? [0] : [Math.round(m(v, 0)[0] * 1e5)])) });
  const home = { lng_e6: Math.round(house[0] * 1e6), lat_e6: Math.round(house[1] * 1e6) };
  const { path } = withLocal(publicRoute, [area])({ lng_e6: Math.round(m(-300, 0)[0] * 1e6), lat_e6: 0 }, home);
  const pts = []; for (let i = 0; i < path.length; i += 2) pts.push([path[i] / 1e5 * 111_320, path[i + 1] / 1e5 * 111_320]);
  const [a, b] = pts.slice(-2);
  assert.ok(Math.abs(b[1] - 22) < 0.5, `ends in a driveway space (${b})`);
  assert.ok(Math.abs(b[0] - a[0]) < 0.05 && b[1] > a[1], 'the last stretch straight up the drive');
  // A unit, or a house beside a lot: no driveway.
  assert.deepEqual(standalone([{ p: house, unit: true }], []), []);
  assert.deepEqual(standalone([{ p: house, unit: false }], [{ lng: house[0], lat: house[1] - 20 / 111_320 }]), []);
});

test("a pin in the front yard drives to the house it belongs to (D478)", async () => {
  const { onHouse } = await import('./local.js');
  const house = [m(-6, 30), m(6, 30), m(6, 42), m(-6, 42), m(-6, 30)];
  const [x, y] = onHouse(m(0, 22), [house]); // 8 m in front of it
  assert.ok(Math.abs(x * 111_320) < 0.1 && Math.abs(y * 111_320 - 36) < 0.1, 'the house\'s middle');
  assert.deepEqual(onHouse(m(0, -40), [house]), m(0, -40), 'nothing within 15 m: as it was');
});
