/**
 * Where a purchase happened, from its description alone (D446), offline: the
 * town and state the card network prints at the end ("CHIPOTLE 1652 NORCROSS
 * GA", "WAL-MART #5416 GARLAND TXUSA", "HOLLY SPRINGSNCUSA", "SUNRISE CAFE
 * LLC ... GEORGETOWN 78626 TX USA"), looked up in the Census towns
 * (us-places.json, built by scripts/data/build-us-places.py). A ZIP is used
 * when the town isn't known. Phone numbers and web addresses mean an online
 * merchant whose printed state is its head office: no place. Pure; tested.
 *
 * @returns { city, state, lat_e6, lng_e6, how: 'town'|'zip' } or null
 */

import { readFileSync } from 'node:fs';

const load = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const TOWNS = load('./us-places.json');
const ZIPS = load('./us-zips.json');

/** The same normalising as the build script: upper case, no punctuation, SAINT/FORT/MOUNT short. */
export function normTown(s) {
  return s.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\bSAINT\b/g, 'ST').replace(/\bFORT\b/g, 'FT').replace(/\bMOUNT\b/g, 'MT')
    .replace(/\s+/g, ' ').trim();
}

// A US phone number (never starts 0 or 1, so a store number like 0023230938 isn't one) or a web address.
const ONLINE = /\b[2-9]\d{2}[2-9]\d{6}\b|\b[2-9]\d{2}[-.][2-9]\d{2}[-.]\d{4}\b|\b[2-9]\d{2}-[2-9]\d{6}\b|\.COM|\bWWW\b|\bHELP\b|\bAMZN\b|\bONLINE\b|\bCOMMERCE\b|\bECOM\b|INSTACAR/;
const titleCase = (s) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/^Ft\b/, 'Fort').replace(/^Mt\b/, 'Mount');

/** A phone number or web address in it: an online merchant, never asked "Where was this?". */
export const looksOnline = (description) => ONLINE.test((description ?? '').toUpperCase());

/** Census towns starting with what's typed ("cedar p" → Cedar Park, TX …), the nearest to `at` first (D474). */
export function searchTowns(q, at = null, max = 6) {
  const want = normTown(q ?? '');
  if (want.length < 2) return [];
  const away = (t) => (at ? Math.hypot(t.lat_e6 - at.lat_e6, (t.lng_e6 - at.lng_e6) * 0.8) : 0);
  const hits = [];
  for (const [state, towns] of Object.entries(TOWNS)) {
    for (const [name, [lat_e6, lng_e6]] of Object.entries(towns)) {
      if (name.startsWith(want)) hits.push({ city: titleCase(name), state, lat_e6, lng_e6 });
    }
  }
  return hits.sort((a, b) => away(a) - away(b) || a.city.length - b.city.length).slice(0, max);
}

/** A town and state as a place, from the Census list. */
export function townPlace(city, state) {
  const hit = TOWNS[state]?.[normTown(city)];
  return hit ? { city: titleCase(normTown(city)), state, lat_e6: hit[0], lng_e6: hit[1], how: 'town' } : null;
}

/** A ZIP's centre, for a home address. */
export function zipPoint(zip) {
  const hit = ZIPS[zip];
  return hit ? { lat_e6: hit[0], lng_e6: hit[1] } : null;
}

export function parsePlace(description) {
  if (!description) return null;
  const s = description.toUpperCase().replace(/\s+/g, ' ').trim().replace(/\s*(USA|US|IND)$/, '');
  // The state is usually last; Apple Pay adds what the shop is after it ("TUCKER GA GROCERY STORE"),
  // so up to three state words from the end are tried, the last first.
  const ends = [s.length];
  for (const m of [...s.matchAll(/ ([A-Z]{2})(?= )/g)].reverse().slice(0, 3)) ends.push(m.index + 3);
  for (const end of ends) {
    const place = placeEndingAt(s.slice(0, end));
    if (place) return place;
  }
  return null;
}

/** The town and state at the very end of `s`. */
function placeEndingAt(text) {
  let s = text;
  // "... TOWN 78626 TX" or "MARIETTA30060 GA": the ZIP comes before the state.
  if (ONLINE.test(s)) return null;
  let zip = null;
  const z = s.match(/(?<!\d)(\d{5})\s+([A-Z]{2})$/);
  if (z) { zip = z[1]; s = `${s.slice(0, z.index)} ${z[2]}`.trim(); }
  const state = s.slice(-2);
  if (!/^[A-Z]{2}$/.test(state) || !TOWNS[state]) return null;
  const rest = s.slice(0, -2).trim();
  if (!rest || ONLINE.test(rest)) return null;

  // The town ends the text: try the last four words down to one, longest first. A word glued to
  // the one before it ("FORESTFOREST HILL") is tried with its front trimmed off.
  const words = rest.split(' ').filter(Boolean);
  for (let k = Math.min(4, words.length); k >= 1; k--) {
    const [first, ...after] = words.slice(-k);
    // A single word is never trimmed ("GARLAND" must not become "LAND"); a glued front keeps 3+ letters.
    const cuts = k === 1 ? 1 : Math.max(1, first.length - 2);
    for (let cut = 0; cut < cuts; cut++) {
      const town = townPlace([first.slice(cut), ...after].join(' '), state);
      if (town) return town;
    }
  }
  if (zip) {
    const at = zipPoint(zip);
    const city = words.slice(-2).join(' ').replace(/^[^A-Z]+/, '');
    // A cut-off name ("VIRGINIA BEAC") takes the full one when only one town in the state starts so.
    const cut = normTown(city);
    const full = cut.length >= 5 ? Object.keys(TOWNS[state]).filter((k) => k.startsWith(cut)) : [];
    if (at) return { city: titleCase(full.length === 1 ? full[0] : city || zip), state, ...at, how: 'zip' };
  }
  return null;
}
