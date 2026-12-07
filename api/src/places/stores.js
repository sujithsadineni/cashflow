/**
 * The store a purchase was made in (D454), from Overture Maps' places built by
 * scripts/data/build-stores.mjs (api/data/map/stores.json, gitignored). Pure matching, tested in
 * stores.test.js; `loadStores()` reads the file once.
 *
 * In order of certainty:
 *   phone    the line prints the store's own (local) phone number
 *   address  the line prints a street number and street, and a place there has the merchant's name
 *   name     a place with the merchant's name in the purchase's town (several: the nearest to it)
 * Nothing found: the town's middle, as before.
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { mapDataDir } from './map-data.js';

const STOP = new Set(['THE', 'AND', 'INC', 'LLC', 'CO', 'CORP', 'LTD', 'STORE', 'STORES', 'RESTAURANT', 'CAFE', 'GRILL', 'BAR', 'KITCHEN', 'MARKET', 'SHOP', 'CENTER', 'WHSE', 'WAREHOUSE', 'SUPERCENTER', 'APLPAY', 'SQ', 'TST', 'PAYPAL', 'OF', 'AT', 'IN', 'USA', 'US']);

/** The words of a name that tell it apart: upper case, no punctuation or numbers, no generic words. "Trader Joe's #123" → ['TRADER', 'JOES']. */
export function nameWords(s) {
  return (s ?? '').toUpperCase().replace(/['’]/g, '').replace(/[^A-Z ]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w));
}

/** A local phone number printed in the line (toll-free numbers are head offices). */
export function phoneIn(text) {
  const m = (text ?? '').match(/\b([2-9]\d{2})[-. ]?(\d{3})[-. ]?(\d{4})\b/);
  return m && !['800', '888', '877', '866', '855', '844', '833'].includes(m[1]) ? `${m[1]}${m[2]}${m[3]}` : null;
}

/** "SPICE BOWL LLC 1200 MAPLE RD MAPLETON" → { number: '1200', street: 'MAPLE' }, or null. */
export function streetIn(text) {
  const m = (text ?? '').toUpperCase().match(/(?<!\d)(\d{2,6})\s+([A-Z]{3,})\b(?:\s+[A-Z]+)*\s+(RD|ROAD|ST|STREET|AVE|AVENUE|DR|DRIVE|BLVD|BOULEVARD|PKWY|PARKWAY|HWY|HIGHWAY|LN|LANE|WAY|CIR|CIRCLE|CT|COURT|PL|PLACE|PIKE|TRL|TRAIL|XING)\b/);
  return m ? { number: m[1], street: m[2] } : null;
}

/** A place's town without Overture's neighbourhood in brackets ("Cary (Harrison)" → "Cary"). */
const townOf = (s) => (s.t ?? '').replace(/\s*\(.*\)$/, '') || null;

const km = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.y - a.y) * r) / 2) ** 2 + Math.cos(a.y * r) * Math.cos(b.y * r) * Math.sin(((b.x - a.x) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/** How much of the merchant's distinctive words the place's name or brand holds (0–1). */
function nameScore(words, place) {
  if (!words.length) return 0;
  const have = new Set([...nameWords(place.n), ...nameWords(place.b)]);
  return words.filter((w) => have.has(w)).length / words.length;
}

/**
 * @param stores   [{ n, b, c, p, a, t, s, z, x, y }] (name, brand, category, phone, address, town, state, zip, lng, lat)
 * @returns find({ merchant, description, town: { city, state, lat_e6, lng_e6 } }) → { lat_e6, lng_e6, name, address, how } | null
 */
export function makeStoreFinder(stores) {
  // By name word (D462): a purchase's candidates are the places holding its least common word,
  // a few hundred at most, not every place within 25 km (thousands, ~6 ms a purchase).
  const byWord = new Map();
  const phones = new Map();
  for (const s of stores) {
    for (const w of new Set([...nameWords(s.n), ...nameWords(s.b)])) (byWord.get(w) ?? byWord.set(w, []).get(w)).push(s);
    const ph = (s.p ?? '').replace(/\D/g, '').slice(-10);
    if (ph.length === 10) (phones.get(ph) ?? phones.set(ph, []).get(ph)).push(s);
  }
  const named = (words, pt, radiusKm) => {
    const lists = words.map((w) => byWord.get(w)).filter(Boolean);
    if (!lists.length) return [];
    const rarest = lists.reduce((a, b) => (a.length <= b.length ? a : b));
    return rarest.filter((s) => km(pt, s) <= radiusKm);
  };
  const answer = (s, how) => ({ lat_e6: Math.round(s.y * 1e6), lng_e6: Math.round(s.x * 1e6), name: s.n, address: s.a ?? null, how });

  /**
   * Every location of a merchant within `radiusKm` of a point, nearest first (D466): the choices
   * the Map's "Driving to …" menu offers. Every distinctive word of the name must be there.
   */
  const near = ({ merchant, description, at, radiusKm = 80, max = 30 }) => {
    const pt = { x: at.lng_e6 / 1e6, y: at.lat_e6 / 1e6 };
    const words = nameWords(merchant).length ? nameWords(merchant) : nameWords(description);
    const seen = new Set();
    return named(words, pt, radiusKm)
      .filter((s) => nameScore(words, s) === 1)
      .map((s) => ({ s, d: km(pt, s) }))
      .sort((a, b) => a.d - b.d)
      .filter(({ s }) => { const k = `${(s.a ?? '').toUpperCase()}|${s.z}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, max)
      .map(({ s, d }) => ({ ...answer(s, 'name'), city: townOf(s), state: s.s ?? null, miles: Math.round((d / 1.609344) * 10) / 10 }));
  };

  function find({ merchant, description, town }) {
    if (!town) return null;
    const pt = { x: town.lng_e6 / 1e6, y: town.lat_e6 / 1e6 };
    const words = nameWords(merchant).length ? nameWords(merchant) : nameWords(description);
    // The store's own phone, printed on the line, and its name agreeing at least a little.
    const ph = phoneIn(description);
    const byPhone = ph ? (phones.get(ph) ?? []).filter((s) => km(pt, s) <= 60) : [];
    const phoneHit = byPhone.find((s) => nameScore(words, s) > 0) ?? (byPhone.length === 1 ? byPhone[0] : null);
    if (phoneHit) return answer(phoneHit, 'phone');

    const around = named(words, pt, 25).map((s) => ({ s, score: nameScore(words, s) })).filter((c) => c.score >= 0.5);
    if (!around.length) return null;
    // A street number and street on the line, and a place there with the name.
    const st = streetIn(description);
    if (st) {
      const at = around.find(({ s }) => (s.a ?? '').toUpperCase().startsWith(`${st.number} `) && (s.a ?? '').toUpperCase().includes(st.street));
      if (at) return answer(at.s, 'address');
    }
    // By name alone it must be every distinctive word of the merchant's name (D459: "Georgia State
    // Parks" is not "Georgia State University"), in the purchase's own town; several: the nearest.
    const whole = around.filter((c) => c.score === 1);
    const city = (town.city ?? '').toUpperCase();
    const inTown = whole.filter(({ s }) => (s.t ?? '').toUpperCase() === city);
    const pool = (inTown.length ? inTown : whole.filter(({ s }) => km(pt, s) <= 12));
    if (!pool.length) return null;
    // The plainest name first ("Walmart" before "Walmart Vision & Glasses" in the same building), then the nearest.
    const extra = (c) => new Set([...nameWords(c.s.n)]).size;
    pool.sort((a, b) => extra(a) - extra(b) || km(pt, a.s) - km(pt, b.s));
    return answer(pool[0].s, 'name');
  }
  /**
   * The store from its own phone alone (D472), for a line that names no town ("WM SUPERCENTER
   * #1234 919-555-0100 NC"): the place with that number whose name agrees, in the state the line
   * ends with when it says one; one such place, or none.
   * @returns { lat_e6, lng_e6, name, address, how: 'phone', city, state } | null
   */
  const byPhone = ({ merchant, description }) => {
    const ph = phoneIn(description);
    if (!ph) return null;
    const words = nameWords(merchant).length ? nameWords(merchant) : nameWords(description);
    const st = (description ?? '').toUpperCase().match(/\b([A-Z]{2})(?:\s+USA)?\s*$/)?.[1];
    const hits = (phones.get(ph) ?? []).filter((s) => nameScore(words, s) > 0 && (!st || s.s === st));
    const one = [...new Map(hits.map((s) => [`${s.a}|${s.z}`, s])).values()];
    return one.length === 1 ? { ...answer(one[0], 'phone'), city: one[0].t ?? null, state: one[0].s ?? null } : null;
  };
  // Search (D474): every word of a place (name, brand, street, town) to the places holding it,
  // built on the first search only, so the Map and Transactions don't pay for it.
  let byToken;
  const tokens = (st) => new Set(`${st.n ?? ''} ${st.b ?? ''} ${st.a ?? ''} ${st.t ?? ''}`.toUpperCase().replace(/['’]/g, '').split(/[^A-Z0-9]+/).filter((w) => w.length >= 2));
  /**
   * Places whose name, street or town hold every word typed, the last one as a prefix ("randol mi"),
   * those with the merchant's name first, then the nearest to `at` (D474).
   * @returns [{ name, address, city, state, lat_e6, lng_e6, miles }]
   */
  const search = ({ q, merchant, at, max = 12 }) => {
    const words = (q ?? '').toUpperCase().replace(/['’]/g, '').split(/[^A-Z0-9]+/).filter(Boolean);
    if (!words.length) return [];
    if (!byToken) {
      byToken = new Map();
      for (const st of stores) for (const w of tokens(st)) (byToken.get(w) ?? byToken.set(w, []).get(w)).push(st);
    }
    const whole = words.slice(0, -1);
    const last = words.at(-1);
    // The candidates: the rarest whole word's places; with only a prefix typed, every word starting with it (capped).
    let pool;
    if (whole.length) pool = whole.map((w) => byToken.get(w) ?? []).reduce((a, b) => (a.length <= b.length ? a : b));
    else {
      if (last.length < 2) return [];
      pool = [];
      for (const [w, list] of byToken) if (w.startsWith(last)) { pool.push(...list); if (pool.length > 20000) break; }
    }
    const pt = at ? { x: at.lng_e6 / 1e6, y: at.lat_e6 / 1e6 } : null;
    const mine = nameWords(merchant);
    const seen = new Set();
    return pool
      .filter((st) => { const t = tokens(st); return whole.every((w) => t.has(w)) && [...t].some((w) => w.startsWith(last)); })
      .map((st) => ({ st, d: pt ? km(pt, st) : 0, ours: mine.length && nameScore(mine, st) === 1 ? 0 : 1 }))
      .sort((a, b) => a.ours - b.ours || a.d - b.d)
      .filter(({ st }) => { const k = `${st.n}|${st.a}|${st.z}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, max)
      .map(({ st, d }) => ({ ...answer(st, 'search'), city: townOf(st), state: st.s ?? null, miles: pt ? Math.round((d / 1.609344) * 10) / 10 : null }));
  };
  // By street number and first street word (D475): the spot of an address the store data holds.
  let byNumber;
  const numberKey = (a) => {
    const m = (a ?? '').toUpperCase().replace(/[.,]/g, ' ').match(/^\s*(\d+)\s+(?:[NSEW]\s+)?([A-Z0-9]+)/);
    return m ? `${m[1]}|${m[2]}` : null;
  };
  /**
   * The spot of a street address (D475): a place in the store data at that number and street, in
   * the town or within 15 km of `at`, the merchant's own first. Offline; null when none is there.
   * @returns { lat_e6, lng_e6, name } | null
   */
  const atAddress = ({ address, city, state, at, merchant }) => {
    const key = numberKey(address);
    if (!key) return null;
    if (!byNumber) {
      byNumber = new Map();
      for (const st of stores) { const k = numberKey(st.a); if (k) (byNumber.get(k) ?? byNumber.set(k, []).get(k)).push(st); }
    }
    const pt = at ? { x: at.lng_e6 / 1e6, y: at.lat_e6 / 1e6 } : null;
    const town = (city ?? '').toUpperCase();
    const here = (byNumber.get(key) ?? []).filter((st) => (!state || st.s === state) && ((townOf(st) ?? '').toUpperCase() === town || (pt && km(pt, st) <= 15)));
    if (!here.length) return null;
    const words = nameWords(merchant);
    const best = here.find((st) => words.length && nameScore(words, st) > 0) ?? here[0];
    return { lat_e6: Math.round(best.y * 1e6), lng_e6: Math.round(best.x * 1e6), name: best.n };
  };
  find.near = near;
  find.byPhone = byPhone;
  find.search = search;
  find.atAddress = atAddress;
  return find;
}

let finder;
/** The finder over the built stores, read once; null when they haven't been built. */
export function loadStores(file = path.join(mapDataDir(), 'stores.json')) {
  if (finder === undefined) finder = existsSync(file) ? makeStoreFinder(JSON.parse(readFileSync(file, 'utf8'))) : null;
  return finder;
}
