/**
 * The ground around a home (D465): its own drives and parking aisles (Overture, built by
 * scripts/data/build-local.mjs into api/data/map/local.json), parking spaces painted along them,
 * and the last stretch of a drive taken through them to a space by the door, instead of from the
 * end of the nearest public street straight across the lawn. Pure but for `loadLocal`; tested in
 * local.test.js.
 *
 * Spaces aren't in the map data (OpenStreetMap rarely draws each one), so they're laid out the way
 * a lot is: 2.7 m wide, 5.4 m deep, either side of a drive's 6.4 m lane, skipping any that would sit
 * on a building, on another road, or on a space already laid.
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { makeRouter } from './roads.js';
import { mapDataDir } from './map-data.js';

const M = 111_320; // metres in a degree of latitude
const WIDTH = 2.7, DEPTH = 5.4, LANE = 3.2; // a space, and half a drive's lane
const ENDS = 5; // no spaces this close to a drive's end (its junction)
const PARK_M = 70; // a place this close to a space parks in it
const CUT_M = 150; // the public route is left this far from the space
const LOTS = new Set(['parking_aisle', 'service']); // drives that have spaces
const SPEED = { parking_aisle: 3, driveway: 3, service: 5, residential: 9, living_street: 5, unclassified: 9, tertiary: 13, secondary: 16, primary: 18 }; // m/s

/** Flat metres around a point, and back: good for a few hundred metres. */
function flat(lng0, lat0) {
  const k = Math.cos((lat0 * Math.PI) / 180);
  return {
    to: ([x, y]) => [(x - lng0) * k * M, (y - lat0) * M],
    from: ([x, y]) => [lng0 + x / (k * M), lat0 + y / M],
  };
}

const distToSeg = ([px, py], [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
const inside = ([x, y], ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

/**
 * Parking spaces along an area's drives.
 * @param roads [{ c: class or subclass, p: [[lng, lat], …] }]
 * @param buildings [[[lng, lat], …]] outer rings
 * @returns [{ lng, lat, bearing, foot: [lng, lat] }]: a space's middle, the way into it (degrees
 *   clockwise from north, from the lane toward its back), and the point on the lane in front of it
 */
export function stallsFor({ roads, buildings }) {
  if (!roads.length) return [];
  const [lng0, lat0] = roads[0].p[0];
  const { to, from } = flat(lng0, lat0);
  const lines = roads.map((r) => ({ c: r.c, p: r.p.map(to) }));
  const blocks = buildings.map((b) => {
    const ring = b.map(to);
    const xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]);
    return { ring, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
  const onBuilding = (q) => blocks.some(({ ring, box }) => q[0] >= box[0] && q[0] <= box[2] && q[1] >= box[1] && q[1] <= box[3] && inside(q, ring));
  const nearRoad = (q, m) => lines.some(({ p }) => { for (let i = 1; i < p.length; i++) if (distToSeg(q, p[i - 1], p[i]) < m) return true; return false; });
  const laid = [];
  const taken = (q) => laid.some((s) => Math.hypot(s.xy[0] - q[0], s.xy[1] - q[1]) < WIDTH * 0.95);

  for (const { c, p } of lines) {
    if (!LOTS.has(c)) continue;
    const lens = [0];
    for (let i = 1; i < p.length; i++) lens.push(lens[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const total = lens.at(-1);
    for (let s = ENDS + WIDTH / 2; s <= total - ENDS - WIDTH / 2; s += WIDTH) {
      let i = 1;
      while (i < p.length - 1 && lens[i] < s) i++;
      const [a, b] = [p[i - 1], p[i]], len = lens[i] - lens[i - 1] || 1;
      const k = (s - lens[i - 1]) / len;
      const at = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      for (const side of [1, -1]) {
        const n = [-u[1] * side, u[0] * side];
        const mid = [at[0] + n[0] * (LANE + DEPTH / 2), at[1] + n[1] * (LANE + DEPTH / 2)];
        const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([cu, cn]) => [mid[0] + u[0] * cu * (WIDTH / 2) + n[0] * cn * (DEPTH / 2), mid[1] + u[1] * cu * (WIDTH / 2) + n[1] * cn * (DEPTH / 2)]);
        if (taken(mid) || nearRoad(mid, LANE + DEPTH / 2 - 0.6) || corners.some((q) => nearRoad(q, LANE - 0.4)) || [mid, ...corners].some(onBuilding)) continue;
        const [lng, lat] = from(mid);
        laid.push({ xy: mid, lng: +lng.toFixed(6), lat: +lat.toFixed(6), bearing: Math.round(((Math.atan2(n[0], n[1]) * 180) / Math.PI + 360) % 360), foot: from(at).map((v) => +v.toFixed(6)) });
      }
    }
  }
  return laid.map(({ xy: _xy, ...s }) => s);
}

const STREETS = new Set(['residential', 'living_street', 'unclassified', 'tertiary']);
const DRIVE_M = 60; // a house this close to its street has a driveway to it
const HOUSE_M = 8; // the driveway's spaces stop this far short of the pin (the house's middle)

/**
 * A standalone house's own driveway (D478): two spaces side by side in front of the house, nose to
 * it, reached from its nearest street, where the lane in front of a space is the street itself, so
 * the car turns in off the street and drives straight up, and backs straight down and out.
 * @param homes [[lng, lat]] standalone houses (not a unit in a complex)
 * @returns { stalls: like stallsFor's, pads: [{ lng, lat, bearing, length, width }] the driveways' asphalt }
 */
export function drivewaysFor({ roads, homes }) {
  const stalls = [], pads = [];
  for (const home of homes) {
    const { to, from } = flat(home[0], home[1]);
    let best = null;
    for (const r of roads) {
      if (!STREETS.has(r.c)) continue;
      const p = r.p.map(to);
      for (let i = 1; i < p.length; i++) {
        const [a, b] = [p[i - 1], p[i]], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / l2)) : 0;
        const q = [a[0] + t * dx, a[1] + t * dy], d = Math.hypot(q[0], q[1]);
        if (d <= DRIVE_M && (!best || d < best.d)) best = { q, d };
      }
    }
    if (!best || best.d < HOUSE_M + LANE + DEPTH / 2) continue;
    const v = [-best.q[0] / best.d, -best.q[1] / best.d]; // from the street to the house
    const u = [v[1], -v[0]];
    const reach = best.d - HOUSE_M; // the spaces' middle, from the street
    const bearing = Math.round(((Math.atan2(v[0], v[1]) * 180) / Math.PI + 360) % 360);
    for (const side of [-1, 1]) {
      const off = (side * (WIDTH + 0.2)) / 2;
      const mid = [best.q[0] + v[0] * reach + u[0] * off, best.q[1] + v[1] * reach + u[1] * off];
      const [lng, lat] = from(mid);
      stalls.push({ lng: +lng.toFixed(6), lat: +lat.toFixed(6), bearing, foot: from([best.q[0] + u[0] * off, best.q[1] + u[1] * off]).map((x) => +x.toFixed(6)) });
    }
    // The asphalt from the street's edge to the spaces' back, two cars wide.
    const length = reach + DEPTH / 2 - LANE, at = from([best.q[0] + v[0] * (LANE + length / 2), best.q[1] + v[1] * (LANE + length / 2)]);
    pads.push({ lng: +at[0].toFixed(6), lat: +at[1].toFixed(6), bearing, length: +length.toFixed(1), width: +(2 * WIDTH + 0.4).toFixed(1) });
  }
  return { stalls, pads };
}

/**
 * Which homes are standalone houses (D478): not a unit (its address has none), and no lot space
 * within 40 m (a townhouse or a complex parks in its lot).
 * @param homes [{ p: [lng, lat], unit }]
 */
export function standalone(homes, stalls) {
  return homes.filter((h) => !h.unit && !stalls.some((s) => metres(h.p, [s.lng, s.lat]) < 40)).map((h) => h.p);
}

const metres = (a, b) => Math.hypot((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * M;

/** An area's drives as a graph for roads.js's router: nodes where lines meet, in 1e-5 degrees. */
export function localGraph(roads) {
  const ids = new Map(), nodes = [], edges = [], shapes = [];
  const node = ([x, y]) => {
    const k = `${Math.round(x * 1e5)},${Math.round(y * 1e5)}`;
    if (!ids.has(k)) { ids.set(k, nodes.length / 2); nodes.push(Math.round(x * 1e5), Math.round(y * 1e5)); }
    return ids.get(k);
  };
  for (const { c, p } of roads) {
    const speed = SPEED[c] ?? 5;
    // A node at least every 20 m, so the public route can be met anywhere along a drive.
    const dense = [p[0]];
    for (let i = 1; i < p.length; i++) {
      const [a, b] = [p[i - 1], p[i]];
      const steps = Math.max(1, Math.ceil(metres(a, b) / 20));
      for (let k = 1; k <= steps; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
    }
    for (let i = 1; i < dense.length; i++) {
      const a = node(dense[i - 1]), b = node(dense[i]);
      if (a === b) continue;
      const m = metres(dense[i - 1], dense[i]);
      edges.push(a, b, Math.round(m), Math.max(1, Math.round(m / speed)));
      shapes.push([]);
    }
  }
  return { nodes, edges, shapes };
}

/**
 * The house itself (D478): the middle of the building a pin is on, or of the nearest within 15 m. A
 * pin from the Census ranges stands a set distance off the street, often in the front yard.
 */
export function onHouse(p, buildings) {
  const k = Math.cos((p[1] * Math.PI) / 180) * M;
  let best = null;
  for (const ring of buildings) {
    const d = inside(p, ring) ? 0 : Math.min(...ring.map(([x, y]) => Math.hypot((x - p[0]) * k, (y - p[1]) * M)));
    if (d <= 15 && (!best || d < best.d)) best = { d, ring };
  }
  if (!best) return p;
  const pts = best.ring.slice(0, -1);
  return [pts.reduce((n, q) => n + q[0], 0) / pts.length, pts.reduce((n, q) => n + q[1], 0) / pts.length];
}

/** An area ready to use: its box, spaces (a lot's, and a standalone house's driveway, D478), the driveways' asphalt, and router. */
export function makeArea({ box, roads, buildings, homes = [] }) {
  const lot = stallsFor({ roads, buildings });
  const drive = drivewaysFor({ roads, homes: standalone(homes, lot).map((p) => onHouse(p, buildings)) });
  return { box, stalls: [...lot, ...drive.stalls], pads: drive.pads, route: makeRouter(localGraph(roads)) };
}

// In 1e-5 degrees like the roads, but kept to a centimetre near a space (a whole unit is 1.1 m, D469).
const e5 = ([x, y]) => [Math.round(x * 1e7) / 100, Math.round(y * 1e7) / 100];
/** Drop points within half a metre of the one before (the lane's node in front of a space, twice). */
const tidy = (path) => {
  const out = [path[0], path[1]];
  for (let i = 2; i < path.length; i += 2) if (Math.hypot(path[i] - out.at(-2), path[i + 1] - out.at(-1)) > 0.45 || i === path.length - 2) out.push(path[i], path[i + 1]);
  return out;
};
const pt = ([x, y]) => ({ lng_e6: Math.round(x * 1e6), lat_e6: Math.round(y * 1e6) });

/** The space a place parks in: the nearest within 70 m in an area around it, or null. */
export function parkingFor(areas, p) {
  const ll = [p.lng_e6 / 1e6, p.lat_e6 / 1e6];
  for (const area of areas) {
    const [x0, y0, x1, y1] = area.box;
    if (ll[0] < x0 || ll[0] > x1 || ll[1] < y0 || ll[1] > y1) continue;
    let best = null, bestM = PARK_M;
    area.stalls.forEach((s, i) => { const d = metres(ll, [s.lng, s.lat]); if (d < bestM) { bestM = d; best = i; } });
    if (best != null) return { area, i: best, stall: area.stalls[best] };
  }
  return null;
}

const lengthOf = (path) => {
  let m = 0;
  for (let i = 2; i < path.length; i += 2) m += metres([path[i - 2] / 1e5, path[i - 1] / 1e5], [path[i] / 1e5, path[i + 1] / 1e5]);
  return Math.round(m);
};
const flip = (path) => { const out = []; for (let i = path.length - 2; i >= 0; i -= 2) out.push(path[i], path[i + 1]); return out; };

const TURN_M = 4.5; // the turning circle's radius (a crossover's is about 5.5 m kerb to kerb)
const ARC = 8; // points on a quarter turn

/** Flat metres around a point in 1e-5 degrees, and back, kept to a centimetre. */
function metresAround([x0, y0]) {
  const k = Math.cos((y0 / 1e5) * (Math.PI / 180)) * 1.1132, l = 1.1132;
  return { to: ([x, y]) => [(x - x0) * k, (y - y0) * l], from: ([x, y]) => [+(x0 + x / k).toFixed(2), +(y0 + y / l).toFixed(2)] };
}
const unit = ([x, y]) => { const n = Math.hypot(x, y) || 1; return [x / n, y / n]; };

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
/** Into the space, flat (x east, y north): from its bearing (D475), else from the path's own points. */
const intoSpace = (bearing, stall, foot) => {
  if (bearing == null) return unit([stall[0] - foot[0], stall[1] - foot[1]]);
  const b = (bearing * Math.PI) / 180;
  return [Math.sin(b), Math.cos(b)];
};
/**
 * The lane in front of a space, the way the car goes along it (D475): square to the space, since
 * spaces are laid square to their lane, toward `toward` (a point the route reaches ~15 m on).
 */
const laneWay = (n, foot, toward) => {
  const d = [n[1], -n[0]];
  return dot(d, [toward[0] - foot[0], toward[1] - foot[1]]) < 0 ? [-d[0], -d[1]] : d;
};
const LEAD = 1.5; // straight along the lane before turning in, and after backing out

/**
 * Backing out of a space (D469, D470, D475), at the start of a path that begins [space, the lane
 * in front of it, …]: straight back, a reversing quarter turn on the car's turning circle with its
 * back swinging away from where it's going, and it stops on the lane facing the way it will drive;
 * then forward along the lane. The lane's direction is the space's own (laid square to it), not a
 * guess from the route, which can reach the space from a crossing aisle (D475).
 * @param bearing the space's bearing (degrees, from the lane into it); without it, read from the path
 * @returns { path, back } back: how many of the path's first points are driven in reverse, counted
 *   the way the map counts them, with the drive's start (the space) once more in front: the point
 *   it stops at is path point `back - 1`
 */
export function backOut(raw, bearing = null) {
  const path = tidy(raw);
  if (path.length < 6) return { path, back: 0 };
  const { to, from } = metresAround([path[0], path[1]]);
  const N = path.length / 2;
  const P = (i) => to([path[i * 2], path[i * 2 + 1]]);
  const stall = P(0), foot = P(1);
  const n = intoSpace(bearing, stall, foot);
  // The way it will drive off: along the lane toward where the route is 15 m on (D471).
  let j = 2;
  while (j < N - 1 && Math.hypot(P(j)[0] - foot[0], P(j)[1] - foot[1]) < 15) j++;
  const d = laneWay(n, foot, P(j));
  const deep = Math.hypot(stall[0] - foot[0], stall[1] - foot[1]);
  const R = Math.min(TURN_M, deep - 0.3);
  // Nothing behind or beside the turn: the route picks up past it, ahead along the lane.
  let k = 2;
  while (k < N - 1 && dot([P(k)[0] - foot[0], P(k)[1] - foot[1]], d) < R + LEAD) k++;
  const c = [foot[0] + n[0] * R - d[0] * R, foot[1] + n[1] * R - d[1] * R];
  const arc = [];
  for (let i = 0; i <= ARC; i++) {
    const a = (i / ARC) * (Math.PI / 2);
    arc.push(...from([c[0] + d[0] * R * Math.cos(a) - n[0] * R * Math.sin(a), c[1] + d[1] * R * Math.cos(a) - n[1] * R * Math.sin(a)]));
  }
  const ahead = from([foot[0] + d[0] * (R + LEAD), foot[1] + d[1] * (R + LEAD)]);
  return { path: [path[0], path[1], ...arc, ...ahead, ...path.slice(k * 2)], back: ARC + 2 };
}

/**
 * Pulling into a space nose first (D469, D470, D475), at the end of a path that ends […, the lane,
 * the lane in front of the space, space]: along the lane, a quarter turn on the turning circle,
 * and straight in. The lane's direction is the space's own (D475), so the turn ends square to the
 * space, not off to one side.
 */
export function pullIn(raw, bearing = null) {
  const path = tidy(raw);
  if (path.length < 6) return path;
  const N = path.length / 2;
  const { to, from } = metresAround([path.at(-2), path.at(-1)]);
  const P = (i) => to([path[i * 2], path[i * 2 + 1]]);
  const stall = P(N - 1), foot = P(N - 2);
  const n = intoSpace(bearing, stall, foot);
  // The way it comes along the lane: from where the route was 15 m back (D471).
  let j = N - 3;
  while (j > 0 && Math.hypot(P(j)[0] - foot[0], P(j)[1] - foot[1]) < 15) j--;
  const back = laneWay(n, foot, P(j)); // pointing back along the lane, toward where it came from
  const d = [-back[0], -back[1]];
  const deep = Math.hypot(stall[0] - foot[0], stall[1] - foot[1]);
  const R = Math.min(TURN_M, deep - 0.3);
  // Nothing past or beside the turn: the route is left before it, back along the lane.
  let k = N - 3;
  while (k > 0 && dot([foot[0] - P(k)[0], foot[1] - P(k)[1]], d) < R + LEAD) k--;
  const lead = from([foot[0] - d[0] * (R + LEAD), foot[1] - d[1] * (R + LEAD)]);
  const c = [foot[0] - d[0] * R + n[0] * R, foot[1] - d[1] * R + n[1] * R];
  const turn = [];
  for (let i = 0; i <= ARC; i++) {
    const a = (i / ARC) * (Math.PI / 2);
    turn.push(...from([c[0] - n[0] * R * Math.cos(a) + d[0] * R * Math.sin(a), c[1] - n[1] * R * Math.cos(a) + d[1] * R * Math.sin(a)]));
  }
  return [...path.slice(0, (k + 1) * 2), ...lead, ...turn, path.at(-2), path.at(-1)];
}

/**
 * Take out the doubling back (D471): where the public route meets the lot's lanes, each end snaps
 * to its own nearest point, and they can overlap by a few metres, so the path runs past and comes
 * back. A point where the path turns more than 150° between two short stretches (under 30 m) is
 * the tip of such a spike: dropped, until none is left. The reverse out of a space (the first
 * `from` points) is left as it is.
 */
export function unspike(path, from = 0) {
  return spikeless(path, from).path;
}
/** unspike, and which of the old points are kept (their indices), to count the lot's points again. */
function spikeless(path, from) {
  const pts = [];
  for (let i = 0; i < path.length; i += 2) pts.push([path[i], path[i + 1], i / 2]);
  if (pts.length < 3) return { path, kept: pts.map((q) => q[2]) };
  const k = Math.cos((pts[0][1] / 1e5) * (Math.PI / 180)) * 1.1132;
  const vec = (a, b) => [(b[0] - a[0]) * k, (b[1] - a[1]) * 1.1132];
  let i = Math.max(1, from);
  while (i < pts.length - 1) {
    const u = vec(pts[i - 1], pts[i]), v = vec(pts[i], pts[i + 1]);
    const lu = Math.hypot(...u), lv = Math.hypot(...v);
    const back = lu && lv ? (u[0] * v[0] + u[1] * v[1]) / (lu * lv) < Math.cos((150 * Math.PI) / 180) : false;
    if (back && Math.min(lu, lv) < 30) { pts.splice(i, 1); i = Math.max(Math.max(1, from), i - 1); } else i++;
  }
  return { path: pts.flatMap((q) => [q[0], q[1]]), kept: pts.map((q) => q[2]) };
}

/**
 * A router that parks (D465): a drive from or to a place with a space near it starts or ends in
 * that space, through the area's own drives; the public route is used up to about 150 m out.
 * @param route roads.js's (from, to) → { metres, path } | null
 */
export function withLocal(route, areas) {
  if (!areas?.length) return route;
  // From a space out to the point `to` (in 1e-5 degrees) on the public route, through the drives.
  const leave = (park, to) => {
    const way = park.area.route(pt(park.stall.foot), { lng_e6: to[0] * 10, lat_e6: to[1] * 10 });
    if (!way || metres([way.path.at(-2) / 1e5, way.path.at(-1) / 1e5], [to[0] / 1e5, to[1] / 1e5]) > 25) return null;
    // The lane's nearest node can lie just past the space: then start from the next one along.
    let lane = way.path;
    if (lane.length >= 4) {
      const f = e5(park.stall.foot), d = (i, q) => Math.hypot(lane[i] - q[0], lane[i + 1] - q[1]);
      if (d(2, f) < d(2, [lane[0], lane[1]])) lane = lane.slice(2);
    }
    return [...e5([park.stall.lng, park.stall.lat]), ...e5(park.stall.foot), ...lane];
  };
  // The public route's point about 150 m out from a space, from the start of `path` (or its end, flipped).
  const cut = (path, park) => {
    const at = [park.stall.lng, park.stall.lat];
    for (let i = 0; i < path.length; i += 2) if (metres(at, [path[i] / 1e5, path[i + 1] / 1e5]) > CUT_M) return i;
    return -1;
  };
  return function parked(from, to) {
    const A = parkingFor(areas, from), B = parkingFor(areas, to);
    if (!A && !B) return route(from, to);
    // Both in one area: all of it on the drives.
    if (A && B && A.area === B.area) {
      if (A.i === B.i) return null;
      const way = A.area.route(pt(A.stall.foot), pt(B.stall.foot));
      if (!way) return route(from, to);
      const out = backOut([...e5([A.stall.lng, A.stall.lat]), ...e5(A.stall.foot), ...way.path, ...e5(B.stall.foot), ...e5([B.stall.lng, B.stall.lat])], A.stall.bearing);
      const path = unspike(pullIn(out.path, B.stall.bearing), out.back);
      return { metres: lengthOf(path), path, from: pt([A.stall.lng, A.stall.lat]), to: pt([B.stall.lng, B.stall.lat]), back: out.back, lot: [path.length / 2, path.length / 2] };
    }
    const main = route(A ? pt([A.stall.lng, A.stall.lat]) : from, B ? pt([B.stall.lng, B.stall.lat]) : to);
    if (!main) return null;
    let path = main.path;
    let back = 0;
    const lot = [0, 0]; // how many points at each end are in the lot (driven slowly, D469)
    if (A) {
      const i = cut(path, A);
      const out = i >= 0 ? leave(A, [path[i], path[i + 1]]) : null;
      if (out) {
        const moved = backOut(out, A.stall.bearing);
        back = moved.back;
        lot[0] = moved.path.length / 2;
        path = [...moved.path, ...path.slice(i + 2)];
      }
    }
    if (B) {
      const rev = flip(path);
      const i = cut(rev, B);
      const out = i >= 0 ? leave(B, [rev[i], rev[i + 1]]) : null;
      if (out) {
        const into = pullIn(flip(out), B.stall.bearing);
        lot[1] = into.length / 2;
        path = [...flip(rev.slice(i + 2)), ...into];
      }
    }
    // No doubling back where the lot's lanes meet the road (D471); the lot's points counted again.
    const n = path.length / 2;
    const { path: clean, kept } = spikeless(path, back);
    path = clean;
    if (lot[0]) lot[0] = kept.filter((i) => i < lot[0]).length;
    if (lot[1]) lot[1] = kept.filter((i) => i >= n - lot[1]).length;
    // from / to: the spaces, so the drive is drawn from and to them, not the pins (D465).
    return { metres: lengthOf(path), path, back, lot, ...(A ? { from: pt([A.stall.lng, A.stall.lat]) } : {}), ...(B ? { to: pt([B.stall.lng, B.stall.lat]) } : {}) };
  };
}

let areas;
/** The areas around the homes, read once; [] when they haven't been built. */
export function loadLocal(file = path.join(mapDataDir(), 'local.json')) {
  if (areas === undefined) areas = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).areas.map(makeArea) : [];
  return areas;
}

/**
 * What the map draws around this month's homes and stores (D465, D468): the spaces within 300 m
 * of a home or 120 m of a store, as [lng, lat, bearing], which of them a car parks in, and where
 * the place is (`at`, so the map can draw only the day's).
 * @param places the month's pins; only homes are used
 * @param days the month's days; their stops
 */
const ll0 = (h) => [h.lng_e6 / 1e6, h.lat_e6 / 1e6];
export function scenesFor(areas, places, days = []) {
  const scenes = new Map();
  const spots = [
    ...places.filter((q) => q.kind === 'home').map((h) => ({ p: h, r: 300, home: true })),
    ...days.flatMap((d) => d.legs.flatMap((l) => l.stops)).map((st) => ({ p: st, r: 120 })),
  ];
  for (const { p: h, r, home } of spots) {
    const park = parkingFor(areas, h);
    if (!park) continue;
    const scene = scenes.get(park.area) ?? { stalls: [], index: new Map(), mine: [], at: [], home: false, pads: [] };
    // A standalone house's driveway (D478), drawn as asphalt under its spaces.
    for (const pad of park.area.pads ?? []) if (metres(ll0(h), [pad.lng, pad.lat]) < r && !scene.pads.includes(pad)) scene.pads.push(pad);
    scene.home ||= Boolean(home);
    const ll = [h.lng_e6 / 1e6, h.lat_e6 / 1e6];
    if (!scene.at.some((q) => metres(q, ll) < 50)) scene.at.push(ll.map((v) => +v.toFixed(5)));
    park.area.stalls.forEach((s, i) => {
      if (scene.index.has(i) || metres(ll, [s.lng, s.lat]) > r) return;
      scene.index.set(i, scene.stalls.length);
      scene.stalls.push([s.lng, s.lat, s.bearing]);
    });
    const mine = scene.index.get(park.i);
    if (mine != null && !scene.mine.includes(mine)) scene.mine.push(mine);
    scenes.set(park.area, scene);
  }
  return [...scenes.values()].map(({ stalls, mine, at, home, pads }) => ({ stalls, mine, at, home, pads: pads.map((q) => [q.lng, q.lat, q.bearing, q.length, q.width]) }));
}
