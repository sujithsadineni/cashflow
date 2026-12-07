/**
 * Where a purchase was, the same everywhere (D475): Transactions' list and Where filter, the
 * opened row's Location, and the Map all read it from here, so an address set, shared or looked
 * up shows on all of them at once.
 *
 *   placeOf  the town: the line (merchants/place.js), the store's own phone, then the answers
 *            (the owner's for this or another purchase at the same store, looked-up stores)
 *   locate   (pinpoint.js) the street, how sure, and the spot on the map
 */

import { query } from '../core/db.js';
import { placeFor as readPlace, KNOWN_PLACES, isHeadOffice } from '../merchants/place.js';
import { parsePlace as censusPlace, townPlace } from './parse-place.js';
import { loadStores } from './stores.js';
import { fromAnswers, ownedPlaces } from './pinpoint.js';

/**
 * A row's place: as the line says it; a line with no town but the store's own phone ("WM
 * SUPERCENTER #1234 919-555-0100 NC") in the store's town (D472); then what the answers say, which
 * can name its town (Forest Hill for a "FT WORTH" line, a town for a line that printed none).
 * @param row  { merchant, description, place_how?, place_city?, place_state?, place_address? }
 */
export function placeOf(row, learned, owned, known = KNOWN_PLACES, stores = loadStores()) {
  let p = readPlace(row, learned);
  if (!p?.town && !p?.online && !p?.edited) {
    const s = stores?.byPhone({ merchant: row.merchant, description: row.description });
    if (s?.city && s.state) p = { online: false, town: s.city, state: s.state, store: p?.store ?? null };
  }
  if (p?.online || p?.edited) return p;
  // A town the line reader cut short or missed ("VIRGINIA BEAC", "PEACHTREE COR"): the Census
  // reader's, the one the Map has always drawn (D446), so both say the same real town (D475).
  if (!p?.town || !townPlace(p.town, p.state)) {
    const census = isHeadOffice(row.description) ? null : censusPlace(row.description);
    if (census?.city) p = { online: false, store: p?.store ?? null, ...p, town: census.city, state: census.state };
  }
  if (!p) return p;
  const a = fromAnswers(row, p, known, owned);
  const town = a?.town ?? p.town;
  const state = a?.state ?? p.state;
  if (!town) return p;
  const where = `${town}, ${state === 'IN' ? 'India' : state}`;
  return { ...p, town, state, label: where, title: p.store && town === p.town && p.title ? p.title : where };
}

/** The owner's place answers with each purchase's line, oldest first (D474): a few hundred rows at most. */
export async function ownerAnswers() {
  const { rows } = await query(
    `SELECT t.merchant, t.description, tp.how, tp.city, tp.state, tp.store_address AS address, tp.lat_e6, tp.lng_e6
       FROM transaction_place tp JOIN transaction t ON t.id = tp.transaction_id
      WHERE tp.how IN ('town', 'store') ORDER BY tp.updated_at`,
  );
  return rows;
}

/** The answers as keys, read once per request. */
export const loadOwned = async () => ownedPlaces(await ownerAnswers());
