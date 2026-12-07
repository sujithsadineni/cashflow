/**
 * The Map (D446). Reads the month's in-person purchases, finds each one's
 * town (the owner's answer, else the description, offline), and hands them
 * to buildMonth. Homes come from statement mailing addresses, by date.
 *
 *   GET  /api/map/month?month=YYYY-MM   people + cars, homes, days, trips, unplaced count
 *   GET  /api/map/unplaced?month=        the rows with no town, for "Where was this?"
 *   PUT  /api/map/places/:id             { how: 'town', city, state, address? }, { how: 'store', name, address, city, state, lat_e6, lng_e6 } or { how: 'none' }
 *   GET  /api/map/stores?txn=&lat_e6=&lng_e6=  the merchant's locations within 50 miles, nearest first (D466)
 *   DELETE /api/map/places/:id          back to what the statement says (D474)
 *   GET  /api/map/places/search?txn=&q=  stores, addresses and towns for Location's search, offline (D474)
 *   PUT  /api/map/home-pin               { key, lat_e6, lng_e6 } the owner's spot for a home (D464)
 *   GET  /api/map/roads, /roads/:name    the offline roads to draw (D447)
 *   GET  /api/map/models[/…]             the parked cars' glTF models (D470)
 *   GET  /api/map/basemap[/…]            the offline street map, its fonts and icons (D451)
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import { z } from 'zod';
import { query } from '../core/db.js';
import { audit } from '../core/audit.js';
import { validate, validateQuery } from '../core/validate.js';
import { spenderSql } from '../money/spend.js';
import { parsePlace, townPlace, looksOnline, searchTowns } from '../places/parse-place.js';
import { buildMonth } from '../places/map-month.js';
import { learnPlaces, isHeadOffice, parsePlace as readLine, KNOWN_PLACES } from '../merchants/place.js';
import { storeNumber, locate } from '../places/pinpoint.js';
import { placeOf, loadOwned } from '../places/where.js';
import { loadRouter, loadStreets, preferStreets } from '../places/roads.js';
import { loadLocal, withLocal, scenesFor } from '../places/local.js';
import { loadPins, withOwnPins } from '../places/homes.js';
import { loadStores } from '../places/stores.js';
import { lodgingOf, loadHotels } from '../places/lodging.js';
import { mapDataDir } from '../places/map-data.js';

export const mapRouter = Router();

/**
 * Categories never drawn (D446): they're billed from a head office or aren't
 * a trip anywhere (ChargePoint prints Campbell CA, Disney+ Burbank, an airline
 * Denver). Fixed strings; matched by name.
 */
export const OFF_MAP = ['Subscriptions', 'Utilities', 'Insurance', 'Rent', 'Travel', 'Education', 'Investment', 'Government', 'EV Charging', 'Card Payment', 'Zelle', 'Phone'];

const monthQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM') });

/**
 * The month's purchases that could be on the map, each with its town (or null) and its spot.
 * Both come from where.js and pinpoint.js, the same as Transactions' list and Location (D475):
 * an address set, shared with the same store, looked up, printed or typed is where its pin goes.
 * The Census list reads the line itself when nothing names a town.
 */
async function monthRows(month) {
  const { rows: history } = await query(
    `SELECT t.merchant, t.description FROM transaction t WHERE t.txn_type IN ('purchase', 'refund')`);
  const learned = learnPlaces(history);
  const stores = loadStores();
  const owned = await loadOwned();
  const { rows } = await query(
    `SELECT t.id, to_char(t.posted_date, 'YYYY-MM-DD') AS posted_date, t.amount_cents, t.description, t.merchant AS merchant_raw,
            COALESCE(NULLIF(t.merchant, ''), t.description) AS merchant, c.name AS category,
            ${spenderSql('t', 'a')} AS person_id,
            tp.how, tp.city, tp.state, tp.lat_e6, tp.lng_e6, tp.store_name, tp.store_address,
            (SELECT st.raw_text FROM staged_transaction st WHERE st.transaction_id = t.id ORDER BY st.id LIMIT 1) AS raw_text
       FROM transaction t
       JOIN account a ON a.id = t.account_id
       LEFT JOIN category c ON c.id = t.category_id
       LEFT JOIN transaction_place tp ON tp.transaction_id = t.id
      WHERE t.txn_type = 'purchase' AND t.amount_cents < 0
        AND t.posted_date >= to_date($1, 'YYYY-MM') AND t.posted_date < to_date($1, 'YYYY-MM') + interval '1 month'
        AND (c.name IS NULL OR NOT (c.name = ANY($2)))
      ORDER BY t.posted_date, t.id`,
    [month, OFF_MAP],
  );
  return rows
    .map((r) => {
      if (r.how === 'none') return r;
      const row = {
        merchant: r.merchant_raw, description: r.description, raw_text: r.raw_text,
        place_how: r.how, place_city: r.city, place_state: r.state, place_address: r.store_address, place_lat_e6: r.lat_e6, place_lng_e6: r.lng_e6,
      };
      const said = placeOf(row, learned, owned, KNOWN_PLACES, stores);
      const spot = said && !said.online ? locate(row, said, stores, KNOWN_PLACES, owned) : null;
      const named = (spot?.town ?? said?.town) && (spot?.state ?? said?.state) ? townPlace(spot?.town ?? said.town, spot?.state ?? said.state) : null;
      const place = named ?? (r.how ? null : isHeadOffice(r.description) ? null : parsePlace(r.description));
      // A phone on the line usually means online, but an in-store line printing its store number
      // or the store's own phone is a store (D472), and so is one an answer placed (D474, D475).
      // With no town, a store number still says "a store": it goes to "Where was this?" (unplaced).
      const lineTown = readLine(r.description)?.town;
      const inStore = Boolean(said?.store || (said?.town && !lineTown && !said.online));
      // The pin: the store itself or its address in the store data; the town's middle is the town's.
      const store = spot?.lat_e6 != null && spot.spot !== 'town'
        ? { lat_e6: spot.lat_e6, lng_e6: spot.lng_e6, name: r.store_name ?? r.merchant, address: spot.address,
            how: r.how === 'store' ? 'picked' : spot.sure >= 90 ? 'address' : 'name', sure: spot.sure, why: spot.why }
        : null;
      return { ...r, online: Boolean(said?.online), inStore, place, store };
    })
    // Left out: the owner said "not a place", nobody's row, or an online merchant (no town to ask about).
    .filter((r) => r.how !== 'none' && r.person_id != null && (r.how === 'town' || r.how === 'store' || r.inStore || (!r.online && !looksOnline(r.description))))
    .map(({ raw_text: _raw, ...r }) => r);
}

mapRouter.get('/month', validateQuery(monthQuery), async (req, res, next) => {
  try {
    const { month } = req.filters;
    const [people, mailed, rows] = await Promise.all([
      query('SELECT id, name, nickname, avatar, car_name, car_shape, car_color FROM person ORDER BY id'),
      query(
        `SELECT a.person_id, s.mailing_address AS line, to_char(s.period_end, 'YYYY-MM-DD') AS period_end
           FROM statement s JOIN account a ON a.id = s.account_id
          WHERE s.mailing_address IS NOT NULL AND a.person_id IS NOT NULL ORDER BY s.period_end`),
      monthRows(month),
    ]);
    const statements = new Map();
    for (const s of mailed.rows) (statements.get(s.person_id) ?? statements.set(s.person_id, []).get(s.person_id)).push(s);
    // Real roads when they've been built (scripts/data/build-roads.mjs, D447); straight lines otherwise.
    // Hotel charges from 45 days before the month to its end: a trip's stay is often booked ahead (D458).
    const { rows: charged } = await query(
      `SELECT to_char(t.posted_date, 'YYYY-MM-DD') AS date, t.description, t.merchant, c.name AS category, ${spenderSql('t', 'a')} AS person_id
         FROM transaction t JOIN account a ON a.id = t.account_id LEFT JOIN category c ON c.id = t.category_id
        WHERE t.txn_type = 'purchase' AND t.amount_cents < 0
          AND t.posted_date >= to_date($1, 'YYYY-MM') - 45 AND t.posted_date < to_date($1, 'YYYY-MM') + interval '1 month'`, [month]);
    const lodging = charged.map((c) => ({ ...lodgingOf(c), date: c.date, person_id: c.person_id })).filter((l) => l.brand);
    // Drives start and end in a parking space by the door where the ground around a home is built (D465).
    // Near home on Overture's streets (parking lanes, one-ways, D467); elsewhere on the Census roads.
    const roads = preferStreets(loadStreets(), loadRouter()), areas = loadLocal();
    const out = buildMonth({ people: people.rows, statements, rows, month, route: roads && withLocal(roads, areas), pin: await homePins(), lodging, hotels: loadHotels() });
    res.json({ month, people: people.rows, ...out, scenes: scenesFor(areas, out.places, out.days) });
  } catch (err) {
    next(err);
  }
});

mapRouter.get('/unplaced', validateQuery(monthQuery), async (req, res, next) => {
  try {
    const rows = (await monthRows(req.filters.month)).filter((r) => !r.place);
    res.json(rows.map(({ id, posted_date, amount_cents, merchant, description, category, person_id }) => ({ id, posted_date, amount_cents, merchant, description, category, person_id })));
  } catch (err) {
    next(err);
  }
});

/**
 * The roads to draw (D447), built by scripts/data/build-roads.mjs into data/map (gitignored):
 * GET /roads gives the layers and their boxes (an empty list when not built); GET /roads/:name
 * one layer. Names are checked against a fixed pattern and the built index, so no other file can
 * be read.
 */
const MAP_DATA = mapDataDir();
const LAYER = /^(us|state-\d{2}|county-\d{5})$/;
const roadIndex = () => {
  const file = path.join(MAP_DATA, 'index.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { layers: [] };
};

mapRouter.get('/roads', (req, res, next) => {
  try {
    const { built, source, layers } = roadIndex();
    res.set('Cache-Control', 'private, max-age=3600').json({ built: built ?? null, source: source ?? null, layers: layers.map(({ name, box, state, county }) => ({ name, box, state, county })) });
  } catch (err) {
    next(err);
  }
});

mapRouter.get('/roads/:name', (req, res, next) => {
  try {
    const { name } = req.params;
    if (!LAYER.test(name) || !roadIndex().layers.some((l) => l.name === name)) return res.status(404).json({ error: 'No such road layer' });
    res.set('Cache-Control', 'private, max-age=86400').type('json').send(readFileSync(path.join(MAP_DATA, 'draw', `${name}.json`)));
  } catch (err) {
    next(err);
  }
});

/**
 * The offline street map (D451), built by scripts/data/build-basemap.mjs into data/map/basemap:
 * GET /basemap says whether it's there; its tiles (read in ranges), fonts and icons are served by
 * name from a fixed pattern, nothing else in that folder.
 */
const BASEMAP = path.join(MAP_DATA, 'basemap');
const BASEMAP_FILE = /^\/(?:(?:metro|us)\.pmtiles|sprites\/(?:light|dark)(?:@2x)?\.(?:json|png)|fonts\/Noto Sans (?:Regular|Medium|Italic)\/\d{1,5}-\d{1,5}\.pbf)$/;

mapRouter.get('/basemap', (req, res) => {
  const file = path.join(BASEMAP, 'index.json');
  res.json(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
});
mapRouter.use('/basemap', (req, res, next) => {
  let name;
  try { name = decodeURIComponent(req.path); } catch { name = ''; }
  return BASEMAP_FILE.test(name) ? next() : res.status(404).json({ error: 'Not a map file' });
}, express.static(BASEMAP, { index: false, maxAge: '7d', fallthrough: false }));

const state2 = z.string().trim().length(2).transform((s) => s.toUpperCase());
/** The parked cars' models (D470, scripts/data/build-models.mjs): the glTF files and their palette, nothing else. */
const MODELS = path.join(MAP_DATA, 'models');
mapRouter.get('/models', (req, res) => {
  const file = path.join(MODELS, 'index.json');
  res.json(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
});
mapRouter.use('/models', (req, res, next) => (/^\/(?:[a-z]+(?:-[a-z]+)*\.glb|Textures\/colormap\.png)$/.test(req.path) ? next() : res.status(404).json({ error: 'Not a model' })),
  express.static(MODELS, { index: false, maxAge: '7d', fallthrough: false }));

const placeSchema = z.discriminatedUnion('how', [
  // The street address is optional (D473): typed by the owner on Location, shown above the town.
  z.object({ how: z.literal('town'), city: z.string().trim().min(1).max(60), state: state2, address: z.string().trim().max(200).nullish() }),
  z.object({ how: z.literal('none') }),
  // A store from GET /stores (D466): its name, address, town and spot.
  z.object({
    how: z.literal('store'), name: z.string().trim().min(1).max(120), address: z.string().trim().max(200).nullable(),
    city: z.string().trim().min(1).max(60), state: state2,
    lat_e6: z.number().int().min(-90_000_000).max(90_000_000), lng_e6: z.number().int().min(-180_000_000).max(180_000_000),
  }),
]);

const storesQuery = z.object({
  txn: z.coerce.number().int().positive(),
  lat_e6: z.coerce.number().int().min(-90_000_000).max(90_000_000),
  lng_e6: z.coerce.number().int().min(-180_000_000).max(180_000_000),
});

/** A purchase's merchant's locations within 50 miles of a point (home), nearest first (D466). */
mapRouter.get('/stores', validateQuery(storesQuery), async (req, res, next) => {
  try {
    const { txn, lat_e6, lng_e6 } = req.filters;
    const { rows } = await query(`SELECT COALESCE(NULLIF(merchant, ''), description) AS merchant, description FROM transaction WHERE id = $1`, [txn]);
    if (!rows.length) return res.status(404).json({ error: 'Transaction not found' });
    const stores = loadStores();
    res.json({ merchant: rows[0].merchant, stores: stores ? stores.near({ ...rows[0], at: { lat_e6, lng_e6 } }) : [] });
  } catch (err) {
    next(err);
  }
});

/** The owner's answer to "Where was this?": a town (from the Census list), or not a place. */
/** The homes' pins: the owner's own (home_pin, D464) over the ones built from the addresses. */
async function homePins() {
  const { rows } = await query('SELECT place_key, lat_e6, lng_e6 FROM home_pin');
  return withOwnPins(new Map(rows.map((r) => [r.place_key, { lat_e6: r.lat_e6, lng_e6: r.lng_e6 }])), loadPins());
}

const homePinSchema = z.object({
  key: z.string().regex(/^[0-9A-Z-]*\|\d{5}$/, 'Not a home'),
  lat_e6: z.number().int().min(-90_000_000).max(90_000_000),
  lng_e6: z.number().int().min(-180_000_000).max(180_000_000),
});

mapRouter.put('/home-pin', validate(homePinSchema), async (req, res, next) => {
  try {
    const { key, lat_e6, lng_e6 } = req.body;
    const { rows: before } = await query('SELECT lat_e6, lng_e6 FROM home_pin WHERE place_key = $1', [key]);
    const { rows } = await query(
      `INSERT INTO home_pin (place_key, lat_e6, lng_e6) VALUES ($1, $2, $3)
       ON CONFLICT (place_key) DO UPDATE SET lat_e6 = EXCLUDED.lat_e6, lng_e6 = EXCLUDED.lng_e6, updated_at = now()
       RETURNING place_key AS key, lat_e6, lng_e6`,
      [key, lat_e6, lng_e6],
    );
    await audit({ action: 'home.pin_set', entityType: 'home_pin', entityId: null, detail: { key, before: before[0] ?? null, after: { lat_e6, lng_e6 } } });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

/** A place answer in words, for History (D474): "100 Main St, Garland, TX", "Online", or null. */
const placeText = (p) => (!p ? null : p.how === 'none' ? 'Online' : [p.store_address, p.city && `${p.city}, ${p.state}`].filter(Boolean).join(', ') || null);

/** The purchase's store number or phone, the key its siblings share (D474); null when the line prints neither. */
function storeKey(description) {
  const line = readLine(description);
  const no = line?.store ?? storeNumber(description);
  return no ? `#${no}` : line?.phone ? `tel:${line.phone}` : null;
}

/** How many other purchases share this one's store (number or phone): the ones an answer here also covers. */
async function sameStore(id) {
  const { rows: [t] } = await query('SELECT merchant, description FROM transaction WHERE id = $1', [id]);
  const key = t && storeKey(t.description);
  if (!key) return 0;
  const { rows } = await query(
    `SELECT t.description FROM transaction t LEFT JOIN transaction_place tp ON tp.transaction_id = t.id
      WHERE t.id <> $1 AND lower(t.merchant) = lower($2) AND t.txn_type IN ('purchase', 'refund') AND tp.transaction_id IS NULL`,
    [id, t.merchant ?? ''],
  );
  return rows.filter((r) => storeKey(r.description) === key).length;
}

/**
 * The towns of the household's other purchases within 45 days of this one, most purchases first
 * (D474): where it most likely was. A state printed on the line keeps its towns first. Only for a
 * line with no town; a few hundred lines read offline.
 */
async function aroundThen(t, state) {
  if (t.city || readLine(t.description)?.town) return [];
  const { rows } = await query(
    `SELECT t.description, tp.city, tp.state FROM transaction t LEFT JOIN transaction_place tp ON tp.transaction_id = t.id
      WHERE t.txn_type = 'purchase' AND t.posted_date BETWEEN $1::date - 45 AND $1::date + 45`, [t.posted_date]);
  const count = new Map();
  for (const r of rows) {
    const town = r.city ? townPlace(r.city, r.state) : parsePlace(r.description);
    if (!town?.city) continue;
    const k = `${town.city}|${town.state}`;
    const e = count.get(k) ?? { city: town.city, state: town.state, lat_e6: town.lat_e6, lng_e6: town.lng_e6, n: 0 };
    e.n++;
    count.set(k, e);
  }
  return [...count.values()].sort((a, b) => (b.state === state) - (a.state === state) || b.n - a.n).slice(0, 5);
}

const searchQuery = z.object({ txn: z.coerce.number().int().positive(), q: z.string().trim().max(80).optional().default('') });

/**
 * Location's search (D474), offline: with nothing typed, the merchant's own branches nearest the
 * purchase's town; typed, any store whose name, street or town holds the words, and Census towns.
 */
mapRouter.get('/places/search', validateQuery(searchQuery), async (req, res, next) => {
  try {
    const { txn, q } = req.filters;
    const { rows: [t] } = await query(
      `SELECT t.merchant, t.description, t.posted_date, t.account_id, tp.city, tp.state FROM transaction t
         LEFT JOIN transaction_place tp ON tp.transaction_id = t.id WHERE t.id = $1`, [txn]);
    if (!t) return res.status(404).json({ error: 'Transaction not found' });
    const line = readLine(t.description);
    // A purchase whose line names no town: the towns the household bought in around then (D474).
    const around = await aroundThen(t, line?.state);
    const at = (t.city && townPlace(t.city, t.state)) || (line?.town && line.state && townPlace(line.town, line.state)) || around[0] || null;
    const stores = loadStores();
    const found = !stores ? [] : q
      ? stores.search({ q, merchant: t.merchant, at })
      : at ? stores.near({ merchant: t.merchant, description: t.description, at, radiusKm: 40, max: 8 }) : [];
    res.json({ merchant: t.merchant, near: at ? `${at.city}, ${at.state}` : null, stores: found, towns: q ? searchTowns(q, at, 5) : [], around });
  } catch (err) {
    next(err);
  }
});

/** Back to the statement (D474): the owner's answer removed, audited; the line is read again as before. */
mapRouter.delete('/places/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Bad id' });
    const { rows: before } = await query('DELETE FROM transaction_place WHERE transaction_id = $1 RETURNING how, city, state, store_name, store_address', [id]);
    if (!before.length) return res.status(404).json({ error: 'Nothing set here' });
    await audit({ action: 'transaction.place_cleared', entityType: 'transaction', entityId: id,
      detail: { changes: { location: { from: placeText(before[0]), to: 'As the statement says' } }, before: before[0] } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

mapRouter.put('/places/:id', validate(placeSchema), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Bad id' });
    const { rows: txn } = await query('SELECT id FROM transaction WHERE id = $1', [id]);
    if (!txn.length) return res.status(404).json({ error: 'Transaction not found' });
    const b = req.body;
    const town = b.how === 'town' ? townPlace(b.city, b.state) : b.how === 'store' ? { city: b.city, state: b.state, lat_e6: b.lat_e6, lng_e6: b.lng_e6 } : null;
    if (b.how === 'town' && !town) return res.status(400).json({ error: `No town called ${b.city} in ${b.state}`, field: 'city' });
    const store = b.how === 'store' ? { name: b.name, address: b.address ?? null } : b.how === 'town' && b.address ? { name: null, address: b.address } : null;

    const { rows: before } = await query('SELECT how, city, state, store_name, store_address FROM transaction_place WHERE transaction_id = $1', [id]);
    const { rows } = await query(
      `INSERT INTO transaction_place (transaction_id, how, city, state, lat_e6, lng_e6, store_name, store_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (transaction_id) DO UPDATE SET how = EXCLUDED.how, city = EXCLUDED.city, state = EXCLUDED.state,
         lat_e6 = EXCLUDED.lat_e6, lng_e6 = EXCLUDED.lng_e6, store_name = EXCLUDED.store_name, store_address = EXCLUDED.store_address, updated_at = now()
       RETURNING transaction_id, how, city, state, store_name, store_address`,
      [id, b.how, town?.city ?? null, town?.state ?? null, town?.lat_e6 ?? null, town?.lng_e6 ?? null, store?.name ?? null, store?.address ?? null],
    );
    const after = { how: rows[0].how, city: rows[0].city, state: rows[0].state, store_name: rows[0].store_name, store_address: rows[0].store_address };
    // The change in words for History (D474), beside the records it came from.
    await audit({ action: 'transaction.place_set', entityType: 'transaction', entityId: id,
      detail: { changes: { location: { from: placeText(before[0]) ?? 'As the statement says', to: placeText(after) } }, before: before[0] ?? null, after } });
    res.json({ ...rows[0], same_store: b.how === 'none' ? 0 : await sameStore(id) });
  } catch (err) {
    next(err);
  }
});
