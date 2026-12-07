/**
 * The Map's playback (D446), pure so it can be tested: a month from /api/map/month becomes one
 * plan per day, and `frameAt` says where every car is and what the camera shows at a moment.
 *
 * Points are already projected to map units ({ x, y }) by the page. Times are seconds at 1×.
 *   - a day opens with the camera gliding to fit everyone's day (CAMERA_S)
 *   - each car goes from where it woke (start) through its stops to where it sleeps (end), as
 *     the API worked out; a hop the API marks 'fly' is a plane, the rest are driven, timed by
 *     distance, with a wait at each stop
 *   - everyone moves at once; the day lasts as long as the longest
 */

// Paced to be watched (D452, the owner found the first one too fast): a drive takes longer the
// farther it goes, gently (the square root of its miles), from 2 s to 14 s at 1×.
export const CAMERA_S = 1.4;
export const STOP_S = 1.1;

const MILES_PER_UNIT = 2.9; // the map is ~2,800 miles across 975 units
const MIN_LEG_S = 2;
const MAX_LEG_S = 14;

const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
export const legTime = (len) => Math.min(MAX_LEG_S, Math.max(MIN_LEG_S, 1.6 + 1.5 * Math.sqrt(len * MILES_PER_UNIT)));

/** A drive's points (the road when there is one, D447) and the distance to each, for walking along it. */
function along(from, to, road) {
  const pts = road?.length ? [from, ...road, to] : [from, to];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  return { pts, cum, len: cum.at(-1) };
}

/** The point `d` (map units) along a drive. */
function at({ pts, cum }, d) {
  let i = 1;
  while (i < cum.length - 1 && cum[i] < d) i++;
  const a = pts[i - 1], b = pts[i];
  const f = cum[i] > cum[i - 1] ? (d - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, i };
}

/**
 * The point `d` (map units) along a drive, and the way it faces: toward a point a little ahead on
 * the road, so the car eases round a corner instead of snapping to each new stretch. Backing out
 * of a space (D469), the first `way.back` units, it faces the other way.
 */
function walk(way, dist, lot = false) {
  const { len } = way;
  const d = Math.min(len, Math.max(0, dist));
  const here = at(way, d);
  // A few metres ahead in a lot (D470), else further: on a highway it smooths the bends.
  const look = Math.min(len * 0.04, 0.02, lot ? 2.5 / M_PER_UNIT : Infinity) || 1e-6;
  // Never across the point where it stops reversing and drives off (D475): looking past it, the
  // car took the way it drives next for the way it backs, faced about, and faced about again.
  const back = way.back ?? 0;
  const reverse = d < back;
  const lo = reverse ? 0 : back, hi = reverse ? back : len;
  // In a lot, the way over a window centred on the car (D477): parked, it's the space's straight
  // (1.4 m) alone, so the car stands square in its space, not along the turn behind it.
  const [a, b] = lot ? [at(way, Math.max(lo, d - look / 2)), at(way, Math.min(hi, d + look / 2))]
    : d + look <= hi ? [here, at(way, d + look)] : [at(way, Math.max(lo, d - look)), here];
  const angle = Math.hypot(b.x - a.x, b.y - a.y) > 1e-9 ? (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 90 + (reverse ? 180 : 0) : 0;
  return { x: here.x, y: here.y, angle, reverse, steer: lot ? steerAt(way, d, reverse) : 0 };
}

/**
 * The front wheels' angle (D470, radians, left positive): how sharply the way bends here, as a
 * car with a 2.9 m wheelbase would steer to follow it (the bicycle model: tan δ = L·κ). Backing
 * up, the wheels turn the other way for the same bend.
 */
function steerAt(way, d, reverse) {
  const h = 1.5 / M_PER_UNIT;
  // Within the reverse or within the drive off, never across the change (D475).
  const back = way.back ?? 0;
  const lo = reverse ? 0 : back, hi = reverse ? back : way.len;
  const dir = (from, to) => { const p = at(way, Math.max(lo, from)), q = at(way, Math.min(hi, to)); return Math.atan2(q.y - p.y, q.x - p.x); };
  let turn = dir(d, d + h) - dir(d - h, d);
  turn = Math.atan2(Math.sin(turn), Math.cos(turn)); // −π…π
  const curvature = turn / (2 * h * M_PER_UNIT); // per metre; positive turning clockwise on the map (y down): right
  const steer = -Math.atan(2.9 * curvature) * (reverse ? -1 : 1);
  return Math.max(-0.6, Math.min(0.6, steer));
}

const M_PER_UNIT = MILES_PER_UNIT * 1609.344;
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/**
 * How a drive that leaves or reaches a parking space is paced (D469): slow in the lot, the slowest
 * backing out and turning in, a pause as it changes from reverse to forward, the usual pace on the
 * road. Speeds in metres a second of playback (the road's is set so it takes its usual time).
 * @returns { s: distances, t: times } sampled along the drive, to look up either way
 */
function paceOf(way, lotA, lotB, back) {
  const len = way.len * M_PER_UNIT, a = lotA * M_PER_UNIT, b = lotB * M_PER_UNIT, r = back * M_PER_UNIT;
  const mid = Math.max(0, len - a - b);
  const road = mid > 1 ? mid / legTime(mid / M_PER_UNIT) : 30;
  const LOT = 30, BLEND = 80;
  const speed = (x) => {
    let v = road;
    if (lotA) v = Math.min(v, LOT + (road - LOT) * smooth((x - a) / BLEND));
    if (lotB) v = Math.min(v, LOT + (road - LOT) * smooth((len - b - x) / BLEND));
    if (x < r) v = 6; // backing out
    if (lotB && len - x < 12) v = Math.min(v, 7); // turning in
    v *= 0.25 + 0.75 * smooth(x / 3) * smooth((len - x) / 3); // away from rest, and to it
    if (r) v *= 0.2 + 0.8 * smooth(Math.abs(x - r) / 2.5); // the change from reverse to forward
    return Math.max(v, 0.5);
  };
  const N = 400, s = new Float64Array(N + 1), t = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) {
    s[i] = (len * i) / N;
    t[i] = t[i - 1] + (s[i] - s[i - 1]) / speed((s[i] + s[i - 1]) / 2);
  }
  for (let i = 0; i <= N; i++) s[i] /= M_PER_UNIT;
  return { s, t };
}

/** How far (map units) a drive has gone `e` seconds in. */
function distanceAt(piece, e) {
  const { pace, way } = piece;
  if (!pace) return ease(Math.min(1, Math.max(0, e / (piece.end - piece.start)))) * way.len;
  const { s, t } = pace;
  if (e <= 0) return 0;
  if (e >= t.at(-1)) return way.len;
  let lo = 0, hi = t.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= e) lo = m; else hi = m; }
  return s[lo] + ((s[hi] - s[lo]) * (e - t[lo])) / (t[hi] - t[lo] || 1);
}

/** The road a car has driven so far today, as point lists (whole drives, then the one under way), for its trail. */
export function driven(leg, t) {
  const out = [];
  for (const p of leg.pieces) {
    if (p.kind !== 'drive' || p.start >= t) continue;
    if (t >= p.end) { out.push(p.way.pts); continue; }
    const d = distanceAt(p, t - p.start);
    const here = at(p.way, d);
    out.push([...p.way.pts.slice(0, here.i), { x: here.x, y: here.y }]);
  }
  return out;
}

/** A box that holds every point, padded, never smaller than `min` units across, in the map's shape. */
export function fitBox(points, { pad = 0.25, min = 6, aspect = 975 / 610 } = {}) {
  const pts = points.filter(Boolean);
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let w = Math.max(min, (x1 - x0) * (1 + pad * 2)), h = Math.max(min / aspect, (y1 - y0) * (1 + pad * 2));
  if (w / h > aspect) h = w / aspect; else w = h * aspect;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const lerpBox = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) });

/** A flight's time (D455): longer the farther, gently, 4–10 s at 1× (Atlanta to Dallas about 8 s). */
export const flightTime = (len) => Math.min(10, Math.max(4, 3.5 + 0.17 * Math.sqrt(len * MILES_PER_UNIT)));
/** Boarding, or landing and finding the car (D455). */
export const AIRPORT_S = 1.2;
/** The runway roll before take-off and after landing, as a part of the flight (D462). */
const ROLL = 0.004;

/**
 * One person's day as timed pieces, starting after the camera move (D455): the API's route, in
 * order — drives (along their roads), stops, a wait at each airport, flights.
 * @param route [{ kind: 'drive', from, to, road } | { kind: 'stop', i } | { kind: 'airport', at, code } | { kind: 'fly', from, to, codes }]
 *              points already on the map ({ x, y }); a piece whose point is off the map is left out
 * @param stops the day's stops, on the map, by index
 * @returns [{ kind: 'drive'|'stop'|'airport'|'fly', from, to, start, end, stop?, way?, code? }]
 */
export function legPlan(route, stops) {
  const out = [];
  let t = CAMERA_S;
  const push = (kind, from, to, dur, extra = {}) => { out.push({ kind, from, to, start: t, end: t + dur, ...extra }); t += dur; };
  let here = null; // where the car is: a stop is spent where its drive ended (a parking space, D468)
  for (const r of route) {
    if (r.kind === 'drive' && r.from && r.to && (dist(r.from, r.to) > 0.01 || r.lot)) {
      const way = along(r.from, r.to, r.road);
      if (r.lot && r.road?.length) {
        // Leaving or reaching a space (D469): the lot's stretch at each end, and the reverse out.
        const n = way.pts.length;
        const lotA = r.lot[0] ? way.cum[Math.min(n - 1, r.lot[0])] : 0;
        const lotB = r.lot[1] ? way.len - way.cum[Math.max(0, n - 1 - r.lot[1])] : 0;
        way.back = r.back ? way.cum[Math.min(n - 1, r.back)] : 0;
        const pace = paceOf(way, lotA, lotB, way.back);
        push('drive', r.from, r.to, pace.t.at(-1), { way, pace, lotA, lotB });
      } else push('drive', r.from, r.to, legTime(way.len), { way });
      here = r.to;
    } else if (r.kind === 'stop' && stops[r.i]) {
      const at = here ?? stops[r.i];
      push('stop', at, at, STOP_S, { stop: r.i });
      here = at;
    } else if (r.kind === 'airport' && r.at) { push('airport', r.at, r.at, AIRPORT_S, { code: r.code }); here = r.at; }
    else if (r.kind === 'fly' && r.from && r.to) { push('fly', r.from, r.to, flightTime(dist(r.from, r.to)), { codes: r.codes }); here = r.to; }
  }
  return out;
}

/**
 * The plan for every day with something on it.
 * @param month the API's month, points projected (stops[].pt, legs' start/end and route points)
 * @returns [{ date, box, legs: [{ person_id, pieces, start, end, stops }], length }]
 */
export function monthPlan(month) {
  const plans = [];
  for (const day of month.days) {
    const legs = [];
    const points = [];
    for (const leg of day.legs) {
      const stops = leg.stops.map((s) => (s.pt ? { ...s, ...s.pt } : null));
      if (!stops.some(Boolean)) continue;
      const pieces = legPlan(leg.route ?? [], stops);
      const start = leg.start?.pt ?? null, end = leg.end?.pt ?? null;
      legs.push({ person_id: leg.person_id, pieces, start, end, stops: stops.filter(Boolean), away: leg.away });
      points.push(start, end, ...pieces.flatMap((p) => [p.from, p.to]));
    }
    if (!legs.length) continue;
    const length = Math.max(...legs.map((l) => l.pieces.at(-1)?.end ?? CAMERA_S));
    plans.push({ date: day.date, box: fitBox(points), legs, length });
  }
  return plans;
}

/** A point along a flight: a raised arc between the two ends. */
function arcAt(a, b, t) {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - dist(a, b) * 0.25;
  const x = (1 - t) ** 2 * a.x + 2 * (1 - t) * t * mx + t ** 2 * b.x;
  const y = (1 - t) ** 2 * a.y + 2 * (1 - t) * t * my + t ** 2 * b.y;
  const dx = 2 * (1 - t) * (mx - a.x) + 2 * t * (b.x - mx), dy = 2 * (1 - t) * (my - a.y) + 2 * t * (b.y - my);
  return { x, y, angle: (Math.atan2(dy, dx) * 180) / Math.PI + 90 };
}

/**
 * Where everything is `t` seconds into a day.
 * @param prevBox the camera at the end of the day before (or the intro's)
 * @returns { box, cars: [{ person_id, x, y, angle, flying, visited }] , done }
 */
export function frameAt(day, t, prevBox) {
  const box = prevBox && t < CAMERA_S ? lerpBox(prevBox, day.box, ease(t / CAMERA_S)) : day.box;
  const cars = day.legs.map((leg) => {
    const piece = leg.pieces.find((p) => t < p.end) ?? leg.pieces.at(-1);
    const visited = leg.pieces.filter((p) => p.kind === 'stop' && p.start <= t).length;
    if (!piece) return { person_id: leg.person_id, ...(leg.start ?? leg.stops[0]), angle: 0, flying: false, visited };
    const k = Math.min(1, Math.max(0, (t - piece.start) / (piece.end - piece.start)));
    // In the air: on the flat map a bowed arc; `flight` lets a 3D map fly it straight and high (D455).
    // Nose up while climbing, down while descending (D462: anticipation and follow-through).
    if (piece.kind === 'fly') return { person_id: leg.person_id, ...arcAt(piece.from, piece.to, ease(k)), flying: true, flight: { from: piece.from, to: piece.to, k: ease(k), alt: Math.sin(Math.PI * ease(k)), nose: Math.cos(Math.PI * ease(k)) * 10 }, visited };
    // At the airport: the plane on the ground, facing where it will fly (or came from).
    if (piece.kind === 'airport') {
      const i = leg.pieces.indexOf(piece);
      const fl = leg.pieces[i + 1]?.kind === 'fly' ? leg.pieces[i + 1] : leg.pieces[i - 1]?.kind === 'fly' ? leg.pieces[i - 1] : null;
      const angle = fl ? (Math.atan2(fl.to.y - fl.from.y, fl.to.x - fl.from.x) * 180) / Math.PI + 90 : 0;
      // The take-off roll speeds up along the runway toward the flight; the landing roll slows to a
      // stop (D462). `roll` is how far along the runway, in parts of the flight (tiny), ahead or behind.
      const departing = leg.pieces[i + 1] === fl;
      const roll = departing ? -ROLL * (1 - k * k) : ROLL * (1 - (1 - k) * (1 - k)); // speeds up to the runway's end; slows to a stop
      return { person_id: leg.person_id, x: piece.from.x, y: piece.from.y, angle, flying: true, flight: fl ? { from: fl.from, to: fl.to, k: departing ? 0 : 1, roll, alt: 0, nose: departing ? 6 * k * k : 0 } : null, visited };
    }
    // `lot`: in a parking lot, leaving or reaching a space or parked in one (D469), where the camera comes in close.
    if (piece.kind === 'drive') {
      const d = distanceAt(piece, t - piece.start);
      const lot = Boolean((piece.lotA && d < piece.lotA) || (piece.lotB && d > piece.way.len - piece.lotB));
      return { person_id: leg.person_id, ...walk(piece.way, d, lot), flying: false, visited, lot };
    }
    // Waiting at a stop, the car keeps facing the way it came in: parked in a space, the space's own
    // way (D477; read as a road, it took the last ~90 m of the drive and stood askew).
    const drove = leg.pieces.slice(0, leg.pieces.indexOf(piece)).reverse().find((p) => p.kind === 'drive');
    const angle = drove ? walk(drove.way, drove.way.len, Boolean(drove.lotB)).angle : 0;
    return { person_id: leg.person_id, x: piece.from.x, y: piece.from.y, angle, flying: false, visited, lot: Boolean(drove?.lotB) };
  });
  return { box, cars, done: t >= day.length };
}
