/**
 * The Follow camera (D456), pure so it can be tested: each frame it moves part of the way from
 * where it is to where it wants to be, by time (not by frame), so it eases in and out and a slow
 * frame never jerks it. When the target is more than half a screen away it pulls back until it
 * fits, pans, then comes back in — the "pan out, pan in" of a fly-to — so taking off, landing, the
 * next day or a jump across states all read as one smooth move.
 *
 *   camera = { center: [lng, lat], zoom, pitch, bearing }
 *   stepCamera(camera, target, dt, { viewPx }) → the camera dt seconds later
 */

const merc = ([lng, lat]) => [(lng + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2];
const unmerc = ([x, y]) => [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI];
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);

/** Rates per second: how fast each part catches up (higher is quicker). */
export const RATES = { pan: 3.2, zoomOut: 3.4, zoomIn: 1.7, pitch: 2.4, bearing: 3 };

/**
 * @param lock   always on the target (a plane: it crosses the country in seconds, D461)
 * @param track  following something that moves (the car): within a screen and a half the centre
 *               stays locked on it (an eased centre falls behind a fast car); farther, it's a jump
 *               (a new day, a landing) and the camera pulls back and pans as below.
 */
export function stepCamera(cur, target, dt, { viewPx = 800, track = false, lock = false } = {}) {
  const [cx, cy] = merc(cur.center), [tx, ty] = merc(target.center);
  // How far the target is, in screen pixels at the zoom now: too far, and the camera pulls back first.
  const apart = Math.hypot(tx - cx, ty - cy) * 512 * 2 ** cur.zoom;
  const fits = apart > viewPx * 0.5 ? cur.zoom - Math.log2(apart / (viewPx * 0.5)) : Infinity;
  const want = Math.min(target.zoom, fits);
  const zoom = cur.zoom + (want - cur.zoom) * ease(dt, want < cur.zoom ? RATES.zoomOut : RATES.zoomIn);
  // Pan once mostly zoomed out: a camera far off pans gently until the target is in view.
  // `lock`: something fast that must never leave the screen (a plane, D461): always on it.
  const pan = lock || (track && apart <= viewPx * 1.5) ? 1 : ease(dt, RATES.pan) * (apart > viewPx * 2 ? 0.35 : 1);
  const center = unmerc([cx + (tx - cx) * pan, cy + (ty - cy) * pan]);
  const turn = ((target.bearing - cur.bearing + 540) % 360) - 180;
  return {
    center,
    zoom,
    pitch: cur.pitch + (target.pitch - cur.pitch) * ease(dt, RATES.pitch),
    bearing: (cur.bearing + turn * ease(dt, RATES.bearing) + 360) % 360,
  };
}

/** Degrees clockwise from north, from one [lng, lat] to another. */
export function headingBetween(a, b) {
  return (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
}

/**
 * How far out to follow a car going `metresPerSecond` on screen, so it crosses no more than
 * `share` of the screen a second: a highway drive pulls back, a street drive comes in (D456).
 */
export function zoomForSpeed(metresPerSecond, lat, viewPx, share = 0.3) {
  if (!(metresPerSecond > 0)) return Infinity;
  const mpp = metresPerSecond / (share * viewPx);
  return Math.log2((40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * mpp));
}
