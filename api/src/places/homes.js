/**
 * The houses found for mailing addresses (D452), built by scripts/data/build-homes.mjs into
 * api/data/map/homes.json (gitignored). `loadPins()` gives line → { lat_e6, lng_e6 } | null, read
 * once; without the file every home stays at its ZIP's middle, as before.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { mapDataDir } from './map-data.js';
import { placeKey } from '../statements/mailing-address.js';

/**
 * The owner's own pins first (D464, table home_pin, by placeKey), then the built ones.
 * @param own Map placeKey → { lat_e6, lng_e6 }
 */
export function withOwnPins(own, built) {
  return (line) => own.get(placeKey(line)) ?? built?.(line) ?? null;
}

let pins;
export function loadPins(file = path.join(mapDataDir(), 'homes.json')) {
  if (pins === undefined) {
    const homes = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).homes : null;
    pins = homes ? (line) => homes[placeKey(line)] ?? null : null;
  }
  return pins;
}
