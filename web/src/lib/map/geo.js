/**
 * The US map, offline (D446): state shapes from us-atlas, drawn with d3-geo's Albers USA (Alaska
 * and Hawaii moved in beside the lower 48), in a 975 × 610 space. Every point from the API is
 * projected here once; a town outside the US has no point and isn't drawn.
 */
import { geoAlbersUsa, geoPath, geoContains } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import us from 'us-atlas/states-10m.json';

export const WIDTH = 975, HEIGHT = 610;
export const US_BOX = { x: 0, y: 0, w: WIDTH, h: HEIGHT };
const projection = geoAlbersUsa().scale(1300).translate([WIDTH / 2, HEIGHT / 2]);
const path = geoPath(projection);

export const STATES = feature(us, us.objects.states).features.map((f) => ({ id: f.id, name: f.properties.name, feature: f, d: path(f) }));
export const STATE_LINES = path(mesh(us, us.objects.states, (a, b) => a !== b));
export const NATION = path(mesh(us, us.objects.states, (a, b) => a === b));

/** [x, y] → { x, y } for a point in millionths of a degree, or null outside the map. */
export function project(p) {
  if (!p || p.lat_e6 == null) return null;
  const xy = projection([p.lng_e6 / 1e6, p.lat_e6 / 1e6]);
  return xy ? { x: xy[0], y: xy[1] } : null;
}

/** A map point back to [lng, lat] (for the street map, D451), or null. */
export const unproject = (p) => (p ? projection.invert([p.x, p.y]) : null);

/** A camera box on the map as [[west, south], [east, north]]. */
export function boxBounds(b) {
  const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h], [b.x + b.w / 2, b.y + b.h / 2]].map((q) => projection.invert(q)).filter(Boolean);
  if (!pts.length) return null;
  return [[Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1]))], [Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))]];
}

/** A road vertex in 1e-5 degrees → [x, y] on the map, or null. */
export const projectE5 = (lng, lat) => projection([lng / 1e5, lat / 1e5]);

/** The state a point is in (for the camera's first stop, and its counties). */
export function stateOf(p) {
  if (!p || p.lat_e6 == null) return null;
  return STATES.find((s) => geoContains(s.feature, [p.lng_e6 / 1e6, p.lat_e6 / 1e6])) ?? null;
}

/** A state's box on the map. */
export function stateBox(state) {
  const [[x0, y0], [x1, y1]] = path.bounds(state.feature);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** County lines inside some states, loaded only when the map needs them (the file is larger). */
export async function countyLines(stateIds) {
  if (!stateIds.length) return '';
  const counties = (await import('us-atlas/counties-10m.json')).default;
  const inside = (c) => stateIds.includes(String(c.id).slice(0, 2));
  return path(mesh(counties, counties.objects.counties, (a, b) => a !== b && inside(a) && inside(b)));
}

const pointsOf = (flat) => {
  const out = [];
  for (let i = 0; i < flat.length; i += 2) { const xy = projectE5(flat[i], flat[i + 1]); if (xy) out.push({ x: xy[0], y: xy[1] }); }
  return out;
};

/** The API's month with every point projected: homes[].pt, trips[].base.pt, and each leg's start, end and stops. */
export function projectMonth(m) {
  return {
    ...m,
    homes: m.homes.map((h) => ({ ...h, pt: project(h) })),
    trips: m.trips.map((t) => ({ ...t, base: { ...t.base, pt: project(t.base) } })),
    days: m.days.map((d) => ({
      ...d,
      legs: d.legs.map((l) => ({
        ...l,
        start: l.start && { ...l.start, pt: project(l.start) },
        end: l.end && { ...l.end, pt: project(l.end) },
        stops: l.stops.map((s) => ({ ...s, pt: project(s) })),
        // The day's route (D455), its points and roads on the map.
        route: (l.route ?? []).map((r) => ({
          ...r,
          ...(r.from ? { from: project(r.from) } : {}),
          ...(r.to ? { to: project(r.to) } : {}),
          ...(r.at ? { at: project(r.at) } : {}),
          ...(r.path ? { road: pointsOf(r.path) } : {}),
        })),
      })),
    })),
  };
}
