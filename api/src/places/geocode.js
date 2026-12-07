/**
 * A house from its address, offline (D452): the Census Bureau's TIGER/Line address ranges
 * ("ADDRFEAT": each stretch of street with the house numbers on its left and right and their ZIPs).
 * The number is placed along the stretch by its share of the range, a few metres to its side, so
 * a home lands on its own block instead of the middle of its ZIP. Pure; tested in geocode.test.js.
 * The ranges are read by scripts/data/build-homes.mjs; nothing is looked up online.
 */

import { distance } from 'fastest-levenshtein';

const SUFFIX = {
  AVENUE: 'AVE', BOULEVARD: 'BLVD', CIRCLE: 'CIR', COURT: 'CT', COVE: 'CV', CROSSING: 'XING', DRIVE: 'DR', HIGHWAY: 'HWY',
  LANE: 'LN', LOOP: 'LOOP', PARKWAY: 'PKWY', PLACE: 'PL', POINT: 'PT', ROAD: 'RD', RUN: 'RUN', SQUARE: 'SQ', STREET: 'ST',
  TERRACE: 'TER', TRAIL: 'TRL', WAY: 'WAY', BEND: 'BND', RIDGE: 'RDG', PASS: 'PASS', PATH: 'PATH', GLEN: 'GLN',
};
const DIRECTION = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW' };

/** A street name the way TIGER and a statement can both be compared: "Oak Hollow Drive" → "OAK HOLLOW DR". */
export function streetName(s) {
  return (s ?? '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
    .map((w) => SUFFIX[w] ?? DIRECTION[w] ?? w).join(' ');
}

/** "100 MAPLE RD APT 12, CARY, NC 27511" → { number: 100, street: 'MAPLE RD', zip: '27511' } (the unit dropped). */
export function parseAddress(line) {
  const parts = (line ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const zip = parts.at(-1)?.match(/\b(\d{5})\b/)?.[1];
  const m = parts[0]?.match(/^(\d+)\s+(.+)$/);
  if (!zip || !m) return null;
  const street = streetName(m[2].replace(/\s+(APT|UNIT|STE|SUITE|#)\s*\S+.*$/i, ''));
  return { number: Number(m[1]), street, zip };
}

const inRange = (n, from, to) => {
  if (from == null || to == null) return false;
  const [lo, hi] = from <= to ? [from, to] : [to, from];
  return n >= lo && n <= hi && (n % 2) === (from % 2);
};

/** The point `f` (0–1) of the way along a line of [lng, lat], and the way it runs there. */
function along(coords, f) {
  const seg = [];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const [x1, y1] = coords[i - 1], [x2, y2] = coords[i];
    const d = Math.hypot((x2 - x1) * Math.cos((y1 * Math.PI) / 180), y2 - y1);
    seg.push(d);
    total += d;
  }
  let want = f * total;
  for (let i = 0; i < seg.length; i++) {
    if (want <= seg[i] || i === seg.length - 1) {
      const k = seg[i] ? Math.min(1, want / seg[i]) : 0;
      const [x1, y1] = coords[i], [x2, y2] = coords[i + 1];
      return { lng: x1 + (x2 - x1) * k, lat: y1 + (y2 - y1) * k, dx: x2 - x1, dy: y2 - y1 };
    }
    want -= seg[i];
  }
  return null;
}

const SIDE_M = 12; // a house sits back from the middle of the street

/**
 * @param addr     parseAddress(line)
 * @param stretches [{ name, lfrom, lto, rfrom, rto, zipl, zipr, coords: [[lng, lat], …] }]
 * @returns { lat_e6, lng_e6, street, how: 'address' } or null when no stretch of that street has the number
 */
export function placeHouse(addr, stretches) {
  if (!addr) return null;
  let best = null;
  for (const s of stretches) {
    const side = inRange(addr.number, s.lfrom, s.lto) && (!s.zipl || s.zipl === addr.zip) ? 'L'
      : inRange(addr.number, s.rfrom, s.rto) && (!s.zipr || s.zipr === addr.zip) ? 'R' : null;
    if (!side) continue;
    const name = streetName(s.name);
    // A statement's typo ("OAK HOLOW DR") still finds its street; a different street doesn't.
    const off = distance(name, addr.street) / Math.max(name.length, addr.street.length);
    if (off > 0.2 || (best && off >= best.off)) continue;
    best = { off, s, side };
  }
  if (!best) return null;
  const { s, side } = best;
  const [from, to] = side === 'L' ? [s.lfrom, s.lto] : [s.rfrom, s.rto];
  const f = from === to ? 0.5 : (addr.number - from) / (to - from);
  const p = along(s.coords, Math.min(1, Math.max(0, f)));
  if (!p) return null;
  // To the house's side of the street: left or right of the way the stretch is drawn.
  const len = Math.hypot(p.dx, p.dy) || 1;
  const metresPerDeg = 111_320;
  const sign = side === 'L' ? 1 : -1;
  const lng = p.lng + ((-p.dy / len) * sign * SIDE_M) / (metresPerDeg * Math.cos((p.lat * Math.PI) / 180));
  const lat = p.lat + ((p.dx / len) * sign * SIDE_M) / metresPerDeg;
  return { lat_e6: Math.round(lat * 1e6), lng_e6: Math.round(lng * 1e6), street: s.name, how: 'address' };
}

/**
 * A house from address points (D478): Overture's (county and city address records, newer than
 * TIGER's 2023 ranges), for a house built since. The point with the house's number, ZIP and street
 * (a typo still finds it, as above); several with the same number and street: the first.
 * @param points [{ number, street, postcode, x, y }] the points around the ZIP, read offline
 * @returns { lat_e6, lng_e6, street, how: 'point' } | null
 */
export function pointHouse(addr, points) {
  if (!addr) return null;
  let best = null;
  for (const p of points) {
    if (String(p.number).trim() !== String(addr.number) || (p.postcode && String(p.postcode).slice(0, 5) !== addr.zip)) continue;
    const name = streetName(p.street ?? '');
    const off = distance(name, addr.street) / Math.max(name.length, addr.street.length, 1);
    if (off > 0.2 || (best && off >= best.off)) continue;
    best = { off, p };
  }
  return best ? { lat_e6: Math.round(best.p.y * 1e6), lng_e6: Math.round(best.p.x * 1e6), street: best.p.street, how: 'point' } : null;
}
