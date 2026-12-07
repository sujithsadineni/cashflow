/**
 * The exact spot of a purchase, and how sure we are of it (D473). Pure: tested in pinpoint.test.js.
 * Runs after placeFor (merchants/place.js) has found the town, on the rows a page shows.
 *
 * "Sure" is how likely the most exact thing shown is right: the street address when there is one,
 * else the town. In order of certainty:
 *   100  set by you
 *    95  another purchase at the same store (its number or phone) that you set (D474)
 *    95  the line prints the store's own phone or street address, and a store there has the name
 *    90  looked up in a public directory by its store number or phone (household/known-places.js),
 *        or a street address printed on the line that no store in the data has
 *    80  the only one of the merchant's stores in the town
 *   <70  one of several in the town: the nearest to the middle (70 / how many)
 *    85  no store found, the town is printed on the line (65 when learned from other rows)
 *    20  only a state or a store number
 */

import { parsePlace } from '../merchants/place.js';
import { townPlace } from './parse-place.js';

/** Phone numbers on lines after the first of the printed text: Amex prints the store's under the charge (D473). */
export function extraLines(raw) {
  return (raw ?? '').split('\n').slice(1).map((l) => l.trim().match(/^\+?1?(\d{10})$/)?.[1]).filter(Boolean).join(' ');
}

const KIND = '(?:RD|ROAD|ST|STREET|AVE|AVENUE|DR|DRIVE|BLVD|BOULEVARD|PKWY|PARKWAY|HWY|HIGHWAY|LN|LANE|LAN|WAY|CIR|CIRCLE|CT|COURT|PL|PLACE|PIKE|TRL|TRAIL|XING)';
const STREET = new RegExp(`(?<![\\d#])(\\d{1,6})\\s+((?:[NSEW]\\.?\\s+)?(?:(?:[A-Z][A-Z.']*|\\d{1,3}(?:ST|ND|RD|TH))\\s+){1,4}?${KIND}(?:\\s+[NS][EW])?)\\b`, 'i');
const titleCase = (s) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b([NSEW])\.? /g, '$1 ').replace(/\b([NS][ew])$/, (m) => m.toUpperCase()).replace(/\bLan$/, 'Ln');
/** The street address printed on the line ("1200 MAPLE GROVE RD" → "1200 Maple Grove Rd"), or null. */
export function printedStreet(description) {
  const m = (description ?? '').match(STREET);
  return m ? `${m[1]} ${titleCase(m[2].replace(/\s+/g, ' '))}` : null;
}

/**
 * The store's number, with or without "#" ("CHIPOTLE 3267 DURHAM", "H&M0572", "SHEETZ 2642"):
 * the first run of 2–6 digits, phones left out. Only a key into the looked-up places, so a
 * wrong guess (a street number) finds nothing.
 */
export function storeNumber(description) {
  const text = (description ?? '').replace(/^(AplPay|SamPay|GglPay)\s+/i, '').replace(/^7-ELEVEN/i, '7ELEVEN')
    .replace(/\b\d{3}[-. ]?\d{3}[-. ]?\d{4}\b/g, ' ');
  return text.match(/(?:#\s?|[A-Z&]|\s)0*(\d{2,6})\b/i)?.[1] ?? null;
}

/** The keys a looked-up place can be filed under: store number, phone, or merchant and town. */
export function knownKeys(merchant, place) {
  const mk = (merchant ?? '').toLowerCase();
  return [
    place?.store && `${mk}|#${place.store}`,
    place?.phone && `tel:${place.phone}`,
    place?.town && `${mk}|${place.town.toLowerCase()}|${place.state ?? ''}`,
  ].filter(Boolean);
}

/**
 * The owner's answers as keys other purchases can share (D474): each set row under its store number,
 * its phone, and its merchant and printed town. Newest answer wins.
 * @param rows  [{ merchant, description, city, state, address, at }] from transaction_place, oldest first
 */
export function ownedPlaces(rows) {
  const owned = new Map();
  for (const r of rows) {
    const line = parsePlace(r.description);
    const store = line?.store ?? storeNumber(r.description);
    // With a store number the number decides; merchant + town only for a line that prints none.
    const keys = knownKeys(r.merchant, { store, phone: line?.phone, town: store ? null : line?.town, state: line?.state });
    for (const k of keys) owned.set(k, { town: r.city, state: r.state, address: r.address ?? null, ...(r.how === 'store' && r.lat_e6 != null ? { lat_e6: r.lat_e6, lng_e6: r.lng_e6 } : {}) });
  }
  return owned;
}

/**
 * @param row     { merchant, description, raw_text?, place_address? }
 * @param place   placeFor's answer (null, online, a town, or a state and store number)
 * @param stores  loadStores()'s finder, or null when the Map's data isn't built
 * @param known   KNOWN_PLACES: { key → { town, state, address? } }
 * @param owned   ownedPlaces(): the owner's answers by store, phone, and merchant + town
 * @returns { address, sure, why, town?, state? } to merge into the place, or null
 */
/**
 * What the answers say, without the store data (D475): the owner's, the owner's for another purchase
 * at the same store, and the looked-up stores. Cheap, so Transactions' list and Where filter run it
 * over every purchase; it's what can move a purchase to another town. null when none applies.
 */
export function fromAnswers(row, place, known = {}, owned = new Map()) {
  if (!place) return null;
  if (place.edited) {
    const picked = row.place_how === 'store' && row.place_lat_e6 != null ? { lat_e6: row.place_lat_e6, lng_e6: row.place_lng_e6 } : {};
    return { address: row.place_address ?? null, sure: 100, why: 'set by you', ...picked };
  }
  if (place.online) return { address: null, sure: 90, why: 'website or app on the statement' };
  const line = parsePlace(row.description);
  const store = place.store ?? storeNumber(row.description);
  // The owner's answer for another purchase at the same store (D474): by its number or phone it's
  // that store; by merchant and town it's likely, not certain (a chain has several in a town).
  const mk = (row.merchant ?? '').toLowerCase();
  const mine = (store && owned.get(`${mk}|#${store}`)) || (line?.phone && owned.get(`tel:${line.phone}`));
  if (mine) return { address: mine.address, town: mine.town, state: mine.state, sure: 95, why: 'same store as one you set', ...spotOf(mine) };
  const nearby = !store && place.town && owned.get(`${mk}|${place.town.toLowerCase()}|${place.state ?? ''}`);
  if (nearby?.address) return { address: nearby.address, town: nearby.town, state: nearby.state, sure: 80, why: `where you set ${row.merchant ?? 'it'} in ${place.town}`, ...spotOf(nearby) };

  const listed = knownKeys(row.merchant, { ...place, store, phone: line?.phone }).map((k) => known[k]).find((k) => k?.address);
  // In the same state: a store number can name the next town over ("FORT WORTH" for a store in a town beside it).
  if (listed && (!place.state || listed.state === place.state)) {
    return { address: listed.address, town: listed.town, state: listed.state, sure: listed.sure ?? 90, why: `looked up${listed.source ? ` (${listed.source})` : ''}` };
  }
  return null;
}

const spotOf = (x) => (x?.lat_e6 != null ? { lat_e6: x.lat_e6, lng_e6: x.lng_e6 } : {});

export function pinpoint(row, place, stores, known = {}, owned = new Map()) {
  if (!place) return null;
  const answered = fromAnswers(row, place, known, owned);
  if (answered) return answered;
  const line = parsePlace(row.description);
  const store = place.store ?? storeNumber(row.description);

  const street = printedStreet(row.description);
  const town = place.town && place.state ? townPlace(place.town, place.state) : null;
  if (!town && street) return { address: street, sure: 90, why: 'street on the statement' };
  if (!town) return { address: null, sure: place.town ? 60 : 20, why: place.town ? 'town on the statement' : 'only the state on the statement' };

  const description = [row.description, extraLines(row.raw_text)].filter(Boolean).join(' ');
  const s = stores?.({ merchant: row.merchant, description, town });
  const printed = line?.town?.toLowerCase() === place.town.toLowerCase();
  if (s?.how === 'phone') return { address: s.address, sure: 95, why: "store's phone on the statement", ...spotOf(s) };
  if (s?.how === 'address') return { address: s.address, sure: 95, why: 'street on the statement', ...spotOf(s) };
  if (street) return { address: street, sure: 90, why: 'street on the statement' };
  if (!s) return { address: null, sure: printed ? 85 : 65, why: printed ? 'town on the statement' : 'town from other purchases' };

  // The store number on the line in a branch's own name in the map data ("FOOD LION #885").
  if (store) {
    const numbered = new RegExp(`#\\s?0*${store}\\b`);
    const hit = stores.near({ merchant: row.merchant, description: row.description, at: town, radiusKm: 40 }).find((x) => numbered.test(x.name));
    if (hit) return { address: hit.address, town: hit.city ?? place.town, state: hit.state ?? place.state, sure: 95, why: 'store number in the map data', ...spotOf(hit) };
  }
  // By name: how many of the merchant's stores are in the town decides how sure the nearest one is.
  const city = place.town.toUpperCase();
  const many = stores.near({ merchant: row.merchant, description: row.description, at: town, radiusKm: 12 })
    .filter((x) => (x.city ?? '').toUpperCase() === city).length;
  if (many <= 1) return { address: s.address, sure: 80, why: `the only one in ${place.town}`, ...spotOf(s) };
  return { address: s.address, sure: Math.max(10, Math.round(70 / many)), why: `nearest of ${many} in ${place.town}`, ...spotOf(s) };
}

/**
 * pinpoint with a spot on the map (D475): the store's own when the store data gave it; else the
 * address found in the store data (an address looked up, shared, printed or typed); else the
 * town's middle (`spot: 'town'`). What the Map draws, so it shows what Location says.
 * @returns pinpoint's answer + { lat_e6, lng_e6, spot: 'store'|'address'|'town' } when there's a town
 */
export function locate(row, place, stores, known = {}, owned = new Map()) {
  const q = pinpoint(row, place, stores, known, owned);
  if (!q || place.online) return q;
  if (q.lat_e6 != null) return { ...q, spot: 'store' };
  const town = q.town ?? place.town;
  const state = q.state ?? place.state;
  const center = town && state ? townPlace(town, state) : null;
  const at = q.address && stores?.atAddress({ address: q.address, city: town, state, at: center, merchant: row.merchant });
  if (at) return { ...q, lat_e6: at.lat_e6, lng_e6: at.lng_e6, spot: 'address' };
  return center ? { ...q, lat_e6: center.lat_e6, lng_e6: center.lng_e6, spot: 'town' } : q;
}
