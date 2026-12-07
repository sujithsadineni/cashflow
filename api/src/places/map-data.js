import path from 'node:path';

/**
 * Where the Map's built data lives (D447–D454: roads, street map, homes, stores): api/data/map,
 * gitignored. MAP_DATA moves it; the route tests point it at an empty folder, so they never
 * depend on (or read) the household's own map data.
 */
export const mapDataDir = () => process.env.MAP_DATA ?? path.resolve(import.meta.dirname, '../../data/map');
