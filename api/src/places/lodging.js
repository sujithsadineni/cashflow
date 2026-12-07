/**
 * Where a trip stayed (D458): a hotel charge — direct, or through Priceline, Expedia, Booking.com —
 * turned into the hotel itself, found in Overture's places near the trip (built by
 * scripts/data/build-hotels.mjs into api/data/map/hotels.json). Pure; tested in lodging.test.js.
 *
 * A booking site prints its own head office ("PRICELN*HOLIDAY INN SA800 CONNECTICUT AVENUE … CT":
 * 800 Connecticut Ave, Norwalk CT is Priceline), so the address on the line is never the hotel's.
 * What's kept is the brand ("HOLIDAY INN") and the hotel town's first letters the bank left ("SA"
 * for Savannah); the hotel is that brand near where the trip went, the town starting so preferred.
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { mapDataDir } from './map-data.js';

// Longest first, so "HOLIDAY INN EXPRESS" wins over "HOLIDAY INN".
export const BRANDS = [
  'HOLIDAY INN EXPRESS', 'HOLIDAY INN', 'HAMPTON INN', 'RESIDENCE INN', 'COURTYARD', 'FAIRFIELD INN', 'SPRINGHILL SUITES',
  'TOWNEPLACE SUITES', 'MARRIOTT', 'DOUBLETREE', 'EMBASSY SUITES', 'HOME2 SUITES', 'HOMEWOOD SUITES', 'TRU BY HILTON', 'HILTON',
  'HYATT PLACE', 'HYATT HOUSE', 'HYATT', 'SHERATON', 'WESTIN', 'RADISSON', 'BEST WESTERN', 'LA QUINTA', 'COMFORT INN',
  'COMFORT SUITES', 'QUALITY INN', 'SLEEP INN', 'DAYS INN', 'SUPER 8', 'MOTEL 6', 'RED ROOF', 'WYNDHAM', 'RAMADA',
  'CANDLEWOOD SUITES', 'STAYBRIDGE SUITES', 'CROWNE PLAZA', 'OMNI', 'RENAISSANCE', 'ALOFT', 'CAMBRIA', 'EXTENDED STAY',
  'AMERICAS BEST VALUE', 'MICROTEL', 'BAYMONT', 'WINGATE', 'HAWTHORN', 'CLARION', 'ECONO LODGE', 'RODEWAY INN',
].sort((a, b) => b.length - a.length);
const BOOKER = /^(?:APLPAY\s+)?(?:PRICELN|PRICELINE|EXPEDIA|EXP|BOOKING\.COM|HOTELS\.COM|AGODA|HOTWIRE)\s*\*\s*/i;
const GENERIC = /\b(HOTEL|INN|SUITES|MOTEL|RESORT|LODGE)\b/;
const RENTALS = /\b(AIRBNB|VRBO)\b/;

/**
 * A lodging charge's brand and the bank's clipped town hint, or null when it isn't lodging.
 * @param row { description, merchant, category }
 * @returns { brand, hint, rental } — rental: a home rental (Airbnb), which has no place to find
 */
export function lodgingOf({ description, merchant, category }) {
  const raw = (description ?? '').toUpperCase().replace(/[^A-Z0-9*.' ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (RENTALS.test(raw)) return { brand: null, hint: null, rental: true };
  const text = raw.replace(BOOKER, '');
  const brand = BRANDS.find((b) => text.includes(b));
  const booked = BOOKER.test(raw);
  if (!brand && !(category === 'Travel' && (booked || GENERIC.test(text))) && !(GENERIC.test(text) && /\bHOTEL|\bINN\b|\bRESORT\b/.test(text))) return null;
  if (!brand) return { brand: (merchant ?? text.split(' ').slice(0, 3).join(' ')).toUpperCase(), hint: null, rental: false };
  // The letters right after the brand, before digits or a space, are the hotel's town cut short.
  const after = text.slice(text.indexOf(brand) + brand.length);
  const hint = after.match(/^\s*([A-Z]{2,})(?=\d|\s|$)/)?.[1] ?? null;
  return { brand, hint, rental: false };
}

const words = (s) => (s ?? '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
const km = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.y - a.y) * r) / 2) ** 2 + Math.cos(a.y * r) * Math.cos(b.y * r) * Math.sin(((b.x - a.x) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/**
 * @param hotels [{ n, a, t, s, x, y }] (name, address, town, state, lng, lat)
 * @returns find({ brand, hint, near: { lat_e6, lng_e6 } }) → { name, address, city, state, lat_e6, lng_e6 } | null
 */
export function makeHotelFinder(hotels) {
  return function find({ brand, hint, near }) {
    if (!brand || !near) return null;
    const want = words(brand);
    const pt = { x: near.lng_e6 / 1e6, y: near.lat_e6 / 1e6 };
    const found = hotels
      .filter((h) => { const have = new Set(words(h.n)); return want.every((w) => have.has(w)); })
      .map((h) => ({ h, d: km(pt, h) }))
      .filter((c) => c.d <= 80);
    if (!found.length) return null;
    // The town the bank began to print (in the hotel's town or name), then the nearest.
    const hinted = hint ? found.filter(({ h }) => (h.t ?? '').toUpperCase().startsWith(hint) || words(h.n).some((w) => w.startsWith(hint) && w.length > hint.length)) : [];
    const pool = hinted.length ? hinted : found;
    pool.sort((a, b) => a.d - b.d);
    const { h } = pool[0];
    return { name: h.n, address: h.a ?? null, city: h.t ?? null, state: h.s ?? null, lat_e6: Math.round(h.y * 1e6), lng_e6: Math.round(h.x * 1e6) };
  };
}

let finder;
/** The finder over the built hotels, read once; null when they haven't been built. */
export function loadHotels(file = path.join(mapDataDir(), 'hotels.json')) {
  if (finder === undefined) finder = existsSync(file) ? makeHotelFinder(JSON.parse(readFileSync(file, 'utf8'))) : null;
  return finder;
}
