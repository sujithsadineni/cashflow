/**
 * The parking around a home (D465): each space as a painted box, and the cars parked in some of
 * them today. The API lays the spaces out (api/src/places/local.js) and says which is the home's
 * own; the other cars change with the day but are the same each time that day is played.
 */

const M = 111_320; // metres in a degree of latitude
const WIDTH = 2.7, DEPTH = 5.4;
// What's parked (D470): Kenney's everyday cars, SUVs most, and now and then a Model Y.
const KINDS = ['sedan', 'sedan', 'suv', 'suv', 'suv-luxury', 'sedan-sports', 'hatchback-sports', 'van', 'truck', 'ev_crossover'];
// What's usually in a lot: mostly white, black, grey and silver, a few colours.
const PAINT = ['#f2f2f0', '#f2f2f0', '#1b1c1e', '#1b1c1e', '#8d9196', '#c3c6ca', '#4b5056', '#24426e', '#8c1d1d', '#30455a', '#6b6255'];

/** A space [lng, lat, bearing] as its painted box: a ring of [lng, lat]. */
export function stallBox([lng, lat, bearing]) {
  const k = Math.cos((lat * Math.PI) / 180), b = (bearing * Math.PI) / 180;
  const n = [Math.sin(b), Math.cos(b)], u = [Math.cos(b), -Math.sin(b)]; // into the space, and across it
  const at = (cu, cn) => [lng + (u[0] * cu * WIDTH / 2 + n[0] * cn * DEPTH / 2) / (k * M), lat + (u[1] * cu * WIDTH / 2 + n[1] * cn * DEPTH / 2) / M];
  return [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), at(-1, -1)];
}

/** A standalone house's driveway (D478) [lng, lat, bearing, length, width] as its asphalt: a ring of [lng, lat]. */
export function padBox([lng, lat, bearing, length, width]) {
  const k = Math.cos((lat * Math.PI) / 180), b = (bearing * Math.PI) / 180;
  const n = [Math.sin(b), Math.cos(b)], u = [Math.cos(b), -Math.sin(b)];
  const at = (cu, cn) => [lng + (u[0] * cu * width / 2 + n[0] * cn * length / 2) / (k * M), lat + (u[1] * cu * width / 2 + n[1] * cn * length / 2) / M];
  return [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), at(-1, -1)];
}

/** A small seeded random, so a day always parks the same cars. */
function seeded(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}

/**
 * Today's parked cars: about half the spaces of each lot, never one a car of ours parks in, at
 * most `max` a lot (the nearest to ours).
 * @param scenes [{ stalls: [[lng, lat, bearing]], mine: [i] }]
 * @returns [{ lngLat, angle, color, shape }], angle: the way the car points (nose in)
 */
export function parkedCars(scenes, day, max = 25) {
  const rand = seeded(day ?? 'month');
  const all = [];
  for (const { stalls, mine } of scenes ?? []) {
    const out = [];
    const free = stalls.map((s, i) => i).filter((i) => !mine.includes(i));
    for (const i of free) {
      if (rand() > 0.5) continue;
      const [lng, lat, bearing] = stalls[i];
      const [hx, hy] = stalls[mine[0] ?? 0];
      out.push({ lngLat: [lng, lat], angle: bearing, color: PAINT[Math.floor(rand() * PAINT.length)], shape: KINDS[Math.floor(rand() * KINDS.length)], far: Math.hypot((lng - hx) * Math.cos((lat * Math.PI) / 180), lat - hy) });
    }
    // The nearest to our own space first, so the cap keeps the ones on camera.
    all.push(...out.sort((x, y) => x.far - y.far).slice(0, max));
  }
  return all.map((car) => { delete car.far; return car; });
}
