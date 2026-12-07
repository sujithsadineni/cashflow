/**
 * Driving along real roads, offline (D447): the network built by scripts/data/build-roads.mjs
 * (Census TIGER/Line) and a fastest-route search on it. `makeRouter(graph)` is pure and tested
 * with a small made-up network; `loadRouter()` reads api/data/map/graph.json once, or gives null
 * when the roads haven't been built (the map then draws straight lines, as before).
 *
 * Points are { lat_e6, lng_e6 }; the graph is in 1e-5 degrees. A route is
 * { metres, seconds, path: [lng_e5, lat_e5, …] } from the road nearest one end to the road
 * nearest the other, or null when either end is far from any road or no way joins them.
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { mapDataDir } from './map-data.js';

const CELL = 1000; // 0.01 degree
// Look for a road up to ~25 km around a point (D459): a town with no local streets in the network
// still reaches the nearest state highway, instead of the whole drive being a straight line.
const SNAP_CELLS = 25;
const TOP_SPEED = 65 * 0.44704; // m/s: the heuristic never overestimates
const MAX_VISITS = 600_000;

/**
 * @param oneway optional, per edge (D467): 1 drives only from its first node to its second,
 *   -1 only the other way, 0 or missing both ways. The TIGER graph has none.
 */
export function makeRouter({ nodes, edges, shapes, oneway = null }) {
  const n = nodes.length / 2, m = edges.length / 4;
  // Adjacency (both directions), as compressed arrays.
  const deg = new Uint32Array(n + 1);
  for (let e = 0; e < m; e++) { deg[edges[e * 4]]++; deg[edges[e * 4 + 1]]++; }
  const start = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) start[i + 1] = start[i] + deg[i];
  const fill = start.slice(0, n), adj = new Uint32Array(m * 2);
  for (let e = 0; e < m; e++) { adj[fill[edges[e * 4]]++] = e; adj[fill[edges[e * 4 + 1]]++] = e; }
  // A grid of nodes for snapping.
  const grid = new Map();
  for (let i = 0; i < n; i++) {
    const k = Math.floor(nodes[i * 2] / CELL) * 100000 + Math.floor(nodes[i * 2 + 1] / CELL);
    (grid.get(k) ?? grid.set(k, []).get(k)).push(i);
  }
  const metresBetween = (a, b) => {
    const rad = Math.PI / 180 / 1e5;
    const [x1, y1, x2, y2] = [nodes[a * 2], nodes[a * 2 + 1], nodes[b * 2], nodes[b * 2 + 1]];
    const h = Math.sin(((y2 - y1) * rad) / 2) ** 2 + Math.cos(y1 * rad) * Math.cos(y2 * rad) * Math.sin(((x2 - x1) * rad) / 2) ** 2;
    return 6371008.8 * 2 * Math.asin(Math.sqrt(h));
  };

  function snap(p) {
    const x = Math.round(p.lng_e6 / 10), y = Math.round(p.lat_e6 / 10);
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    const squash = Math.cos((y / 1e5) * (Math.PI / 180));
    let best = -1, bestD = Infinity;
    for (let r = 0; r <= SNAP_CELLS && best < 0; r++) {
      for (let i = cx - r; i <= cx + r; i++) for (let j = cy - r; j <= cy + r; j++) {
        if (Math.max(Math.abs(i - cx), Math.abs(j - cy)) !== r) continue;
        for (const id of grid.get(i * 100000 + j) ?? []) {
          const d = ((nodes[id * 2] - x) * squash) ** 2 + (nodes[id * 2 + 1] - y) ** 2;
          if (d < bestD) { bestD = d; best = id; }
        }
      }
      // A nearer node can sit in the next ring out: look one ring further once something is found.
      if (best >= 0 && r < SNAP_CELLS) {
        const r2 = r + 1;
        for (let i = cx - r2; i <= cx + r2; i++) for (let j = cy - r2; j <= cy + r2; j++) {
          if (Math.max(Math.abs(i - cx), Math.abs(j - cy)) !== r2) continue;
          for (const id of grid.get(i * 100000 + j) ?? []) {
            const d = ((nodes[id * 2] - x) * squash) ** 2 + (nodes[id * 2 + 1] - y) ** 2;
            if (d < bestD) { bestD = d; best = id; }
          }
        }
      }
    }
    return best;
  }

  // A*, on seconds, with a binary heap.
  const g = new Float64Array(n).fill(Infinity), via = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  const touched = [];
  function search(a, b) {
    for (const i of touched) { g[i] = Infinity; via[i] = -1; done[i] = 0; }
    touched.length = 0;
    const heap = [[metresBetween(a, b) / TOP_SPEED, a]];
    g[a] = 0; touched.push(a);
    const push = (item) => { heap.push(item); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let s = i; if (l < heap.length && heap[l][0] < heap[s][0]) s = l; if (r < heap.length && heap[r][0] < heap[s][0]) s = r; if (s === i) break; [heap[s], heap[i]] = [heap[i], heap[s]]; i = s; } } return top; };
    let visits = 0;
    while (heap.length && visits < MAX_VISITS) {
      const [, u] = pop();
      if (done[u]) continue;
      done[u] = 1; visits++;
      if (u === b) return true;
      for (let k = start[u]; k < start[u + 1]; k++) {
        const e = adj[k];
        if (oneway && oneway[e] && (oneway[e] === 1 ? edges[e * 4] : edges[e * 4 + 1]) !== u) continue; // against a one-way
        const v = edges[e * 4] === u ? edges[e * 4 + 1] : edges[e * 4];
        const cost = g[u] + edges[e * 4 + 3];
        if (cost < g[v]) {
          if (g[v] === Infinity) touched.push(v);
          g[v] = cost; via[v] = e;
          push([cost + metresBetween(v, b) / TOP_SPEED, v]);
        }
      }
    }
    return false;
  }

  const cache = new Map();
  return function route(from, to) {
    const a = snap(from), b = snap(to);
    if (a < 0 || b < 0) return null;
    const k = `${a}-${b}`;
    if (cache.has(k)) return cache.get(k);
    let out = null;
    if (a === b) out = { metres: 0, seconds: 0, path: [nodes[a * 2], nodes[a * 2 + 1]] };
    else if (search(a, b)) {
      // Walk back from b, adding each road piece's shape the right way round.
      const pieces = [];
      let metres = 0;
      for (let v = b; v !== a;) {
        const e = via[v];
        const [ea, eb] = [edges[e * 4], edges[e * 4 + 1]];
        const u = ea === v ? eb : ea;
        const inside = shapes[e];
        const pts = [];
        for (let i = 0; i < inside.length; i += 2) pts.push(inside[i], inside[i + 1]);
        // The shape runs from the edge's first node to its second.
        const forward = ea === u;
        const seq = [];
        if (forward) seq.push(...pts);
        else for (let i = pts.length - 2; i >= 0; i -= 2) seq.push(pts[i], pts[i + 1]);
        pieces.push([...seq, nodes[v * 2], nodes[v * 2 + 1]]);
        metres += edges[e * 4 + 2];
        v = u;
      }
      out = { metres, seconds: g[b], path: [nodes[a * 2], nodes[a * 2 + 1], ...pieces.reverse().flat()] };
    }
    if (cache.size > 5000) cache.clear();
    cache.set(k, out);
    return out;
  };
}

let loaded;
/** The router over the built roads, read once; null when api/data/map/graph.json isn't there. */
export function loadRouter(file = path.join(mapDataDir(), 'graph.json')) {
  if (loaded === undefined) loaded = existsSync(file) ? makeRouter(JSON.parse(readFileSync(file, 'utf8'))) : null;
  return loaded;
}

let streets;
/**
 * The streets around home (D467): Overture's roads with parking lanes and one-ways, built by
 * scripts/data/build-streets.mjs into streets.json for a box (about 50 miles around home).
 * @returns the router, with `.box` [west, south, east, north]; null when not built
 */
export function loadStreets(file = path.join(mapDataDir(), 'streets.json')) {
  if (streets === undefined) {
    const data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    streets = data ? Object.assign(makeRouter(data), { box: data.box }) : null;
  }
  return streets;
}

/** The streets router when both ends are inside its box (and it finds a way), else the other. */
export function preferStreets(near, far) {
  if (!near) return far;
  const [x0, y0, x1, y1] = near.box;
  const inside = (p) => p.lng_e6 / 1e6 >= x0 && p.lng_e6 / 1e6 <= x1 && p.lat_e6 / 1e6 >= y0 && p.lat_e6 / 1e6 <= y1;
  return (from, to) => (inside(from) && inside(to) ? near(from, to) : null) ?? far?.(from, to) ?? null;
}
