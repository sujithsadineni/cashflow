import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Map as MapLibre, Marker, NavigationControl, Popup, addProtocol, setWorkerUrl } from 'maplibre-gl';
// MapLibre 6 looks for its worker beside its own file, which the bundler moves: give it the worker,
// a single self-contained file, by its own URL (dev and build alike).
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Protocol } from 'pmtiles';
import { layers, namedFlavor } from '@protomaps/basemaps';
import { unproject, boxBounds } from '../../lib/map/geo';
import { carColor } from '../../lib/map/cars';
import { driven } from '../../lib/map/timeline';
import { stepCamera, zoomForSpeed } from '../../lib/map/camera';
import { Car } from './Car';
import { carLayer, parkedLayer } from './car3d';
import { stallBox, padBox, parkedCars } from '../../lib/map/parking';

/**
 * The street map (D451, rebuilt D456): MapLibre over an offline OpenStreetMap extract, in the app's
 * light or dark theme, tilted into 3D. The app's own API serves its tiles, fonts and icons.
 *
 *   layers, bottom up: earlier days' drives and stops, kept for the month (D456, D457) · today's
 *   plan, faint · the road driven today, solid · place pins (homes, homes before, airports,
 *   hotels, D458) · today's stops · the cars
 *
 *   views   'flat' top-down · '3d' tilted, buildings up · 'follow' low behind the car (the first
 *           Follow, D451), the car and the plane in 3D
 *   camera  flat and 3D fly to each scene (pulling back and coming in, MapLibre's fly-to); Follow
 *           steers every frame with stepCamera: behind the car at the owner's zoom, pulling back
 *           for the airport and the flight and settling in on landing. Paused, the map is the
 *           owner's to move. Classic and Reduce Motion: flat, and the camera jumps.
 */

let protocolAdded = false;
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const api = (p) => `${window.location.origin}/api/map/basemap/${p}`;
const shortName = (s) => {
  const name = s.merchants?.[0] ?? s.city;
  const cut = name.length > 22 ? `${name.slice(0, 21)}…` : name;
  return s.merchants?.length > 1 ? `${cut} +${s.merchants.length - 1}` : cut;
};

function style(theme) {
  const flavor = namedFlavor(theme === 'dark' ? 'dark' : 'light');
  // The whole country from the small extract; the detailed one on top from zoom 9 where it has tiles.
  const us = layers('us', flavor, { lang: 'en' }).map((l) => ({ ...l, id: `us-${l.id}`, ...(l.type === 'symbol' ? { maxzoom: 9 } : {}) }));
  const metro = layers('metro', flavor, { lang: 'en' }).filter((l) => l.type !== 'background').map((l) => ({ ...l, id: `metro-${l.id}`, minzoom: Math.max(9, l.minzoom ?? 0) }));
  return {
    version: 8,
    glyphs: api('fonts/{fontstack}/{range}.pbf'),
    sprite: api(`sprites/${theme === 'dark' ? 'dark' : 'light'}`),
    // A sky above the horizon, seen when the camera tilts low.
    sky: { 'sky-color': theme === 'dark' ? '#0d1117' : '#cfe3f7', 'horizon-color': theme === 'dark' ? '#1f2633' : '#eef4fa', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-color': theme === 'dark' ? '#11151c' : '#eef3f8', 'fog-ground-blend': 0.8 },
    sources: {
      us: { type: 'vector', url: `pmtiles://${api('us.pmtiles')}`, attribution: '© <a href="https://openstreetmap.org/copyright">OpenStreetMap</a> · Protomaps' },
      metro: { type: 'vector', url: `pmtiles://${api('metro.pmtiles')}` },
    },
    layers: [
      ...us,
      ...metro,
      // Buildings standing up, by their mapped height, else their floors, else a low default.
      {
        id: 'cf-3d', type: 'fill-extrusion', source: 'metro', 'source-layer': 'buildings', minzoom: 14,
        paint: {
          'fill-extrusion-color': css('--color-rule-str') || 'gray',
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, ['coalesce', ['get', 'height'], ['*', ['coalesce', ['get', 'building:levels'], 2], 3.2], 7]],
          'fill-extrusion-opacity': 0.85,
        },
      },
    ],
  };
}

const empty = { type: 'FeatureCollection', features: [] };
const collection = (features) => ({ type: 'FeatureCollection', features });
const point = (lnglat, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: lnglat } });
const line = (coords, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: coords } });
const lineOf = (pts, properties) => { const c = pts.map(unproject).filter(Boolean); return c.length > 1 ? line(c, properties) : null; };

/** A flight's arc, sampled in map space (as the flat map draws it) and turned into lng/lat. */
function arc(from, to) {
  const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2 - Math.hypot(to.x - from.x, to.y - from.y) * 0.25;
  const out = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const ll = unproject({ x: (1 - t) ** 2 * from.x + 2 * (1 - t) * t * mx + t ** 2 * to.x, y: (1 - t) ** 2 * from.y + 2 * (1 - t) * t * my + t ** 2 * to.y });
    if (ll) out.push(ll);
  }
  return out;
}

/**
 * The place pins (D458): a badge in the place's colour, lit from the top left, a white rim, a
 * pointed tail and a soft shadow, with a white glyph: home, a home before, an airport, a hotel.
 * Drawn once into images; the layer stands them upright when the map tilts.
 */
const PINS = {
  home: { color: '#0a84ff', glyph: 'M3.5 11.2 12 4l8.5 7.2V20h-5.6v-5.2H9.1V20H3.5z' },
  old_home: { color: '#8e8e93', glyph: 'M3.5 11.2 12 4l8.5 7.2V20h-5.6v-5.2H9.1V20H3.5z' },
  airport: { color: '#5e5ce6', glyph: 'M21 15.5v-1.8l-7.6-4.8V4.2a1.4 1.4 0 0 0-2.8 0v4.7L3 13.7v1.8l7.6-2.4v4.6l-2 1.5V21l3.4-1 3.4 1v-1.8l-2-1.5v-4.6z' },
  hotel: { color: '#ff9f0a', glyph: 'M7 12.5a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2zm11.2-5.2H11v6.4H4V6H2v13.5h2v-2.8h16v2.8h2v-8.6a3.6 3.6 0 0 0-3.8-3.6z' },
};
function pinImage({ color, glyph }) {
  const S = 2, w = 40 * S, h = 52 * S;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.scale(S, S);
  // Shadow on the ground, then the tail, then the badge.
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath(); g.ellipse(20, 49, 7, 2.2, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = color;
  g.beginPath(); g.moveTo(14, 34); g.lineTo(20, 47); g.lineTo(26, 34); g.closePath(); g.fill();
  const grad = g.createRadialGradient(14, 12, 2, 20, 20, 19);
  grad.addColorStop(0, 'rgba(255,255,255,0.55)'); grad.addColorStop(0.35, color); grad.addColorStop(1, color);
  g.shadowColor = 'rgba(0,0,0,0.3)'; g.shadowBlur = 4; g.shadowOffsetY = 1.5;
  g.fillStyle = grad;
  g.beginPath(); g.arc(20, 20, 16, 0, Math.PI * 2); g.fill();
  g.shadowColor = 'transparent';
  g.lineWidth = 2.5; g.strokeStyle = 'white'; g.stroke();
  g.translate(8, 8);
  g.fillStyle = 'white';
  g.fill(new Path2D(glyph));
  return { width: w, height: h, data: new Uint8Array(g.getImageData(0, 0, w, h).data.buffer) };
}

function addOverlays(map, theme) {
  for (const [kind, pin] of Object.entries(PINS)) if (!map.hasImage(`pin-${kind}`)) map.addImage(`pin-${kind}`, pinImage(pin), { pixelRatio: 2 });
  const ink = css('--color-ink') || (theme === 'dark' ? '#fff' : '#111');
  const paper = css('--color-paper') || (theme === 'dark' ? '#000' : '#fff');
  for (const id of ['cf-pads', 'cf-lots', 'cf-history', 'cf-visited', 'cf-routes', 'cf-driven', 'cf-stops', 'cf-places', 'cf-pulse']) map.addSource(id, { type: 'geojson', data: empty });
  const round = { 'line-cap': 'round', 'line-join': 'round' };
  // The parking around home (D465): asphalt spaces with white lines, close in only.
  // A standalone house's driveway (D478): asphalt under its two spaces, no lines.
  map.addLayer({ id: 'cf-pads', type: 'fill', source: 'cf-pads', minzoom: 15.5, paint: { 'fill-color': theme === 'dark' ? '#33363b' : '#b4b8be', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15.5, 0, 16.5, 0.9] } });
  map.addLayer({ id: 'cf-lots', type: 'fill', source: 'cf-lots', minzoom: 15.5, paint: { 'fill-color': theme === 'dark' ? '#33363b' : '#b4b8be', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15.5, 0, 16.5, 0.9] } });
  map.addLayer({ id: 'cf-lots-paint', type: 'line', source: 'cf-lots', minzoom: 16.5, paint: { 'line-color': theme === 'dark' ? '#c9ccd1' : '#ffffff', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 17, 0.6, 20, 2.5] } });
  // Earlier this month in each person's colour, faint while the month plays and full once it's done
  // (D457): where they drove, and the places they went, named when close.
  map.addLayer({ id: 'cf-history', type: 'line', source: 'cf-history', layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 1.5, 12, 3, 16, 5], 'line-opacity': ['get', 'o'] } });
  map.addLayer({ id: 'cf-visited', type: 'circle', source: 'cf-visited', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 3.5, 12, 6, 16, 9], 'circle-color': ['get', 'color'], 'circle-opacity': ['get', 'o'], 'circle-stroke-color': paper, 'circle-stroke-width': 2, 'circle-stroke-opacity': ['get', 'o'] } });
  map.addLayer({ id: 'cf-visited-label', type: 'symbol', source: 'cf-visited', minzoom: 11, layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': ink, 'text-opacity': ['get', 'o'], 'text-halo-color': paper, 'text-halo-width': 1.5 } });
  // Today: the plan faint, the road driven solid with a soft glow behind the car (D452).
  map.addLayer({ id: 'cf-route', type: 'line', source: 'cf-routes', filter: ['==', ['get', 'kind'], 'drive'], layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-opacity': 0.35, 'line-dasharray': [1.5, 1.5] } });
  map.addLayer({ id: 'cf-flight', type: 'line', source: 'cf-routes', filter: ['==', ['get', 'kind'], 'fly'], layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [0.5, 2.5] } });
  map.addLayer({ id: 'cf-driven-glow', type: 'line', source: 'cf-driven', layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': 14, 'line-blur': 8, 'line-opacity': 0.4 } });
  map.addLayer({ id: 'cf-driven-casing', type: 'line', source: 'cf-driven', layout: round, paint: { 'line-color': paper, 'line-width': 7.5 } });
  map.addLayer({ id: 'cf-driven', type: 'line', source: 'cf-driven', layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': 4.5 } });
  // Homes, homes before, airports and hotels: pins standing up off the map (D458).
  map.addLayer({
    id: 'cf-places', type: 'symbol', source: 'cf-places',
    layout: {
      'icon-image': ['concat', 'pin-', ['get', 'kind']], 'icon-anchor': 'bottom', 'icon-size': ['case', ['==', ['get', 'kind'], 'old_home'], 0.8, 1],
      'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', 'icon-allow-overlap': true,
      'text-field': ['get', 'label'], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 0.35], 'text-optional': true,
      'symbol-sort-key': ['match', ['get', 'kind'], 'home', 0, 'hotel', 1, 'airport', 2, 3],
    },
    paint: { 'text-color': ink, 'text-halo-color': paper, 'text-halo-width': 2, 'icon-opacity': ['case', ['==', ['get', 'kind'], 'old_home'], 0.85, 1] },
  });
  // A ring that pulses out from a stop the moment the car reaches it (D462: exaggerated feedback).
  map.addLayer({ id: 'cf-pulse', type: 'circle', source: 'cf-pulse', paint: { 'circle-radius': ['get', 'r'], 'circle-color': 'transparent', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 3, 'circle-stroke-opacity': ['get', 'o'] } });
  map.addLayer({ id: 'cf-stop', type: 'circle', source: 'cf-stops', paint: { 'circle-radius': 11, 'circle-color': ['case', ['get', 'seen'], ['get', 'color'], paper], 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2.5 } });
  map.addLayer({ id: 'cf-stop-n', type: 'symbol', source: 'cf-stops', layout: { 'text-field': ['to-string', ['get', 'n']], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': ['case', ['get', 'seen'], '#ffffff', ['get', 'color']] } });
  map.addLayer({ id: 'cf-stop-label', type: 'symbol', source: 'cf-stops', layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Medium'], 'text-size': 13, 'text-offset': [0, -1.5], 'text-anchor': 'bottom', 'text-optional': true }, paint: { 'text-color': ink, 'text-halo-color': paper, 'text-halo-width': 2 } });
}

/** Where the followed vehicle is on the map: the car on the ground, or the plane along its flight. */
function placeOf(c) {
  if (!c) return null;
  if (c.flying && c.flight) {
    const a = unproject(c.flight.from), b = unproject(c.flight.to);
    if (a && b) {
      // On the ground at an airport, `roll` moves it along the runway (toward or away from the flight).
      const k = c.flight.k + (c.flight.roll ?? 0);
      const ll = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      const heading = (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
      return { ll, heading, flying: true, alt: c.flight.alt, nose: c.flight.nose ?? 0, a, b };
    }
  }
  const ll = unproject(c);
  return ll ? { ll, heading: c.angle ?? 0, flying: Boolean(c.flying), alt: 0, reverse: Boolean(c.reverse), lot: Boolean(c.lot), steer: c.steer ?? 0 } : null;
}

const NO_SCENES = []; // one empty list, so the effects below don't rerun every frame

export function StreetMap({ goal, day, frame, t = 0, history, people, places = [], scenes = NO_SCENES, onStop, onMoveHome, still, theme, view, followId, playing, speed = 1 }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const markers = useRef(new Map()); // person_id → { marker, root, node, flying }
  const vehicle = useRef(null); // the 3D car / plane layer
  const parked = useRef(null); // the cars parked around home (D465)
  const cam = useRef({ key: null, at: 0, zoom: 16 }); // the camera's memory between frames
  const [ready, setReady] = useState(false);
  // A home pin being dragged to the house (D464): { key, ll }; the pin's marker while it is.
  const [moving, setMoving] = useState(null);
  const [saving, setSaving] = useState(false);
  const mover = useRef(null);
  const flat = still || view === 'flat';
  const person = (id) => people.find((p) => p.id === id);

  // The map, once per theme (its colours are in the style).
  useEffect(() => {
    if (!protocolAdded) { setWorkerUrl(workerUrl); addProtocol('pmtiles', new Protocol().tile); protocolAdded = true; }
    const map = new MapLibre({ container: el.current, style: style(theme), bounds: boxBounds(goal), attributionControl: { compact: true }, maxPitch: 75, fadeDuration: 0 });
    map.addControl(new NavigationControl({ visualizePitch: true, showZoom: true }), 'top-right');
    // Following, the zoom is a target the camera eases to (D454): + / − and the wheel move it.
    const nudge = (by) => { if (cam.current.following) cam.current.zoom = Math.min(19, Math.max(12, cam.current.zoom + by)); };
    const box = map.getContainer();
    box.querySelector('.maplibregl-ctrl-zoom-in')?.addEventListener('click', () => nudge(1), true);
    box.querySelector('.maplibregl-ctrl-zoom-out')?.addEventListener('click', () => nudge(-1), true);
    box.addEventListener('wheel', (e) => nudge(-e.deltaY * 0.004), { capture: true, passive: true });
    map.on('load', () => {
      addOverlays(map, theme);
      parked.current = parkedLayer();
      map.addLayer(parked.current.layer);
      vehicle.current = carLayer();
      map.addLayer(vehicle.current.layer);
      setReady(true);
    });
    map.on('click', 'cf-stop', (e) => { const f = e.features?.[0]; if (f) onStop?.(f.properties.person_id, f.properties.i); });
    // A pin says what it is (D462): home, a home before, an airport, a hotel, and its address.
    map.on('click', 'cf-places', (e) => {
      const f = e.features?.[0];
      if (!f) return;
      const card = document.createElement('div');
      const kind = document.createElement('div');
      kind.className = 'cf-popup-kind';
      kind.textContent = { home: 'Home', old_home: 'Home before', airport: 'Airport', hotel: 'Stayed here' }[f.properties.kind] ?? '';
      const name = document.createElement('div');
      name.className = 'cf-popup-name';
      name.textContent = f.properties.label;
      card.append(kind, name);
      if (f.properties.sub) { const sub = document.createElement('div'); sub.className = 'cf-popup-sub'; sub.textContent = f.properties.sub; card.append(sub); }
      const popup = new Popup({ offset: [0, -46], closeButton: false, className: 'cf-popup', maxWidth: '260px' }).setLngLat(f.geometry.coordinates).setDOMContent(card);
      // A home found from its address can sit on the wrong building: drag it onto the house (D464).
      if (f.properties.key && (f.properties.kind === 'home' || f.properties.kind === 'old_home')) {
        const move = document.createElement('button');
        move.type = 'button';
        move.className = 'cf-popup-btn hit';
        move.textContent = 'Move pin';
        move.addEventListener('click', () => { popup.remove(); setMoving({ key: f.properties.key, ll: f.geometry.coordinates }); });
        card.append(move);
      }
      popup.addTo(map);
    });
    for (const id of ['cf-stop', 'cf-places']) {
      map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
    }
    mapRef.current = map;
    // A handle for the headless checks (ui-shots steps); never in a production build.
    if (import.meta.env.DEV) window.__cfMap = map;
    const ms = markers.current;
    const memory = cam.current;
    return () => {
      for (const m of ms.values()) { m.marker.remove(); setTimeout(() => m.root.unmount()); }
      ms.clear();
      map.remove();
      mapRef.current = null;
      memory.key = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the camera is set below, not here
  }, [theme]);

  const live = () => (ready && mapRef.current?.getSource('cf-stops') ? mapRef.current : null);

  // Earlier days this month, in each person's colour: faint while playing, full when done (D457).
  useEffect(() => {
    const map = live();
    if (!map) return;
    const o = history?.bright ? 0.95 : 0.3;
    map.getSource('cf-history').setData(collection((history?.lines ?? []).map((l) => lineOf(l.pts, { color: carColor(person(l.person_id)), o: history.bright ? 0.85 : 0.3 })).filter(Boolean)));
    map.getSource('cf-visited').setData(collection((history?.stops ?? []).map((s) => { const ll = unproject(s); return ll && point(ll, { label: shortName(s), color: carColor(person(s.person_id)), o }); }).filter(Boolean)));
    map.getSource('cf-places').setData(collection(places.map((q) => point([q.lng_e6 / 1e6, q.lat_e6 / 1e6], { kind: q.kind, label: q.label, key: q.key ?? null, sub: q.address ?? (q.kind === 'airport' ? q.name : null) ?? null }))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, history, places]);

  // The parking around home (D465): its spaces, and today's parked cars (not in Flat).
  useEffect(() => {
    const map = live();
    if (!map) return;
    map.getSource('cf-lots').setData(collection(scenes.flatMap((sc) => sc.stalls.map((s) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [stallBox(s)] } })))));
    map.getSource('cf-pads').setData(collection(scenes.flatMap((sc) => (sc.pads ?? []).map((q) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [padBox(q)] } })))));
    // Parked cars only where today goes: home's lot and the day's stores' (D468).
    const near = (sc) => sc.home || (day?.legs ?? []).some((l) => l.stops.some((st) => sc.at.some(([x, y]) => Math.hypot((x - st.lng_e6 / 1e6) * 0.83, y - st.lat_e6 / 1e6) < 0.004)));
    parked.current?.set(flat ? [] : parkedCars(scenes.filter(near), day?.date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, scenes, day?.date, flat]);

  // Moving a home: the pin becomes a marker to drag, close in so the house can be picked out;
  // the standing pin hides meanwhile. Escape or Cancel puts everything back.
  useEffect(() => {
    const map = live();
    if (!map || !moving) return undefined;
    const { key, ll } = moving;
    map.setFilter('cf-places', ['!=', ['get', 'key'], key]);
    const marker = new Marker({ draggable: true, color: '#0a84ff' }).setLngLat(ll).addTo(map);
    mover.current = marker;
    map.easeTo({ center: ll, zoom: Math.max(map.getZoom(), 17.5), pitch: 0, bearing: 0, duration: 600 });
    const esc = (e) => { if (e.key === 'Escape') setMoving(null); };
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('keydown', esc); marker.remove(); mover.current = null; if (map.getLayer('cf-places')) map.setFilter('cf-places', null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, moving]);
  const save = async () => {
    const at = mover.current?.getLngLat();
    if (!at || !moving) return;
    setSaving(true);
    try {
      await onMoveHome?.({ key: moving.key, lat_e6: Math.round(at.lat * 1e6), lng_e6: Math.round(at.lng * 1e6) });
      setMoving(null);
    } finally {
      setSaving(false);
    }
  };

  // Today: the plan and the stops (filled once reached).
  const visitedKey = frame?.cars.map((c) => c.visited).join(',') ?? '';
  useEffect(() => {
    const map = live();
    if (!map) return;
    const routes = [], stops = [];
    for (const leg of day?.legs ?? []) {
      const color = carColor(person(leg.person_id));
      for (const pc of leg.pieces) {
        if (pc.kind === 'drive') routes.push(lineOf(pc.way.pts, { color, kind: 'drive' }));
        if (pc.kind === 'fly') routes.push(line(flat ? arc(pc.from, pc.to) : [unproject(pc.from), unproject(pc.to)].filter(Boolean), { color, kind: 'fly' }));
      }
      const car = frame?.cars.find((c) => c.person_id === leg.person_id);
      leg.stops.forEach((s, i) => { const ll = unproject(s); if (ll) stops.push(point(ll, { n: i + 1, i, person_id: leg.person_id, color, label: shortName(s), seen: still || (car?.visited ?? 0) > i })); });
    }
    map.getSource('cf-routes').setData(collection(routes.filter(Boolean)));
    map.getSource('cf-stops').setData(collection(stops));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, day, visitedKey, still, people, flat]);

  // The arrival pulse (D462): for under a second after the car reaches a stop. Not when still.
  useEffect(() => {
    const map = live();
    if (!map) return;
    const rings = [];
    for (const leg of still ? [] : day?.legs ?? []) {
      const color = carColor(person(leg.person_id));
      for (const pc of leg.pieces) {
        const age = t - pc.start;
        if (pc.kind !== 'stop' || age < 0 || age > 0.9) continue;
        const ll = unproject(pc.from);
        if (ll) rings.push(point(ll, { color, r: 11 + age * 32, o: 0.7 * (1 - age / 0.9) }));
      }
    }
    map.getSource('cf-pulse').setData(collection(rings));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- every frame
  }, [ready, day, t, still]);

  // The road driven so far today, every frame (all of it when still).
  useEffect(() => {
    const map = live();
    if (!map) return;
    const features = [];
    for (const leg of day?.legs ?? []) {
      const color = carColor(person(leg.person_id));
      for (const pts of driven(leg, still ? Infinity : t)) { const f = lineOf(pts, { color }); if (f) features.push(f); }
    }
    map.getSource('cf-driven').setData(collection(features));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, day, t, still]);

  // The cars: the followed one in 3D (car or plane) outside the flat view, everyone else flat markers.
  const followed = frame?.cars.find((c) => c.person_id === followId) ?? frame?.cars[0] ?? null;
  useEffect(() => {
    const map = live();
    if (!map) return;
    const where = !flat ? placeOf(followed) : null;
    const in3d = where && (view === 'follow' || where.flying) ? where : null;
    const color = followed && carColor(person(followed.person_id));
    if (in3d) vehicle.current?.set({ kind: in3d.flying ? 'plane' : 'car', shape: person(followed.person_id)?.car_shape ?? 'suv', lngLat: in3d.ll, angle: in3d.heading, reverse: in3d.reverse, steer: in3d.steer ?? 0, lot: in3d.lot, alt: in3d.alt, nose: still ? 0 : in3d.nose ?? 0, color, visible: true });
    else vehicle.current?.set({ visible: false });
    const here = new Set();
    for (const c of frame?.cars ?? []) {
      const ll = unproject(c);
      if (!ll) continue;
      here.add(c.person_id);
      let m = markers.current.get(c.person_id);
      if (!m) {
        const node = document.createElement('div');
        m = { marker: new Marker({ element: node, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat(ll).addTo(map), root: createRoot(node), node, flying: null };
        markers.current.set(c.person_id, m);
      }
      if (m.flying !== c.flying) {
        const p = person(c.person_id);
        m.root.render(c.flying
          ? <svg width="30" height="30" viewBox="-12 -12 24 24" aria-hidden="true"><path d="M0 -12 L2 -4 L11 1 L11 3.5 L2 1 L1.5 7 L4.5 9.5 L4.5 11 L0 9.6 L-4.5 11 L-4.5 9.5 L-1.5 7 L-2 1 L-11 3.5 L-11 1 L-2 -4 Z" fill={carColor(p)} stroke="white" strokeWidth="0.8" /></svg>
          : <Car shape={p?.car_shape ?? 'suv'} color={carColor(p)} size={34} />);
        m.flying = c.flying;
      }
      m.marker.setLngLat(ll).setRotation(c.angle ?? 0);
      m.node.style.visibility = in3d && followed?.person_id === c.person_id ? 'hidden' : '';
    }
    for (const [id, m] of markers.current) if (!here.has(id)) { m.marker.remove(); setTimeout(() => m.root.unmount()); markers.current.delete(id); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- every frame
  }, [ready, frame, flat, view]);

  // The camera.
  useEffect(() => {
    const map = live();
    if (!map || moving) return;
    const following = view === 'follow' && !still && day;
    cam.current.following = Boolean(following);
    if (following) {
      if (!playing) { cam.current.at = 0; return; } // paused: the owner's to move
      const where = placeOf(followed);
      if (!where) return;
      const now = performance.now();
      const dt = cam.current.at ? Math.min(0.1, (now - cam.current.at) / 1000) : 0.016;
      cam.current.at = now;
      // What to look at: the car from just behind; on the runway a little back; in the air, far
      // enough back to see the flight between its two airports.
      let target;
      if (where.flying && where.a && where.b) {
        const fit = map.cameraForBounds([[Math.min(where.a[0], where.b[0]), Math.min(where.a[1], where.b[1])], [Math.max(where.a[0], where.b[0]), Math.max(where.a[1], where.b[1])]], { padding: 60 });
        target = where.alt > 0
          ? { center: where.ll, zoom: Math.max(4, (fit?.zoom ?? 6) - 0.2), pitch: 45, bearing: where.heading }
          : { center: where.ll, zoom: 13.5, pitch: 55, bearing: where.heading };
      } else {
        // The car's speed on the ground, smoothed: faster pulls the camera back (never in past the owner's zoom).
        const prev = cam.current.last;
        if (prev && dt > 0) {
          const m = Math.hypot((where.ll[0] - prev[0]) * Math.cos((prev[1] * Math.PI) / 180), where.ll[1] - prev[1]) * 111_320;
          const v = m / dt;
          cam.current.speed = v > 50_000 ? 0 : (cam.current.speed ?? v) + (v - (cam.current.speed ?? v)) * (1 - Math.exp(-dt * 2));
        }
        const fast = zoomForSpeed(cam.current.speed ?? 0, where.ll[1], map.getContainer().clientWidth);
        const zoom = Math.min(cam.current.zoom, fast);
        // In a parking lot, leaving or reaching a space (D469): in close and low; on the road, back out.
        // The camera eases between them (stepCamera), so it pulls back as the car turns onto the street.
        target = where.lot ? { center: where.ll, zoom: Math.max(zoom, 19.3), pitch: 68, bearing: where.heading } : { center: where.ll, zoom, pitch: 62, bearing: where.heading };
      }
      cam.current.last = where.flying ? null : where.ll;
      const c = map.getCenter();
      // Easing keeps pace with the playback (D461): at 4× a pull-back takes a quarter of the time.
      const pace = dt * Math.min(4, Math.max(1, speed));
      const next = stepCamera({ center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }, target, pace, { viewPx: map.getContainer().clientWidth, track: !where.flying, lock: where.flying });
      map.jumpTo({ ...next, padding: { top: Math.round(map.getContainer().clientHeight * 0.3), bottom: 0, left: 0, right: 0 } });
      return;
    }
    // Flat and 3D: fly to each new scene (a day, the month, the intro), timed to the playback speed.
    const key = `${day?.date ?? 'none'}|${view}|${goal.x.toFixed(2)}|${goal.w.toFixed(2)}`;
    if (cam.current.key === key) return;
    cam.current.key = key;
    const bounds = boxBounds(goal);
    if (!bounds) return;
    const fit = map.cameraForBounds(bounds, { padding: 40 });
    if (!fit) return;
    const move = { center: fit.center, zoom: Math.min(fit.zoom, 16), pitch: day && !flat ? 50 : 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } };
    if (still) map.jumpTo(move);
    else map.flyTo({ ...move, duration: Math.max(500, 1500 / speed), curve: 1.5, essential: true });
  });

  return (
    <div className="relative h-full w-full">
      <div ref={el} className="h-full w-full" role="img" aria-label={day ? `Street map of ${day.date}` : 'Street map'} />
      {moving && (
        <div className="apple-pane absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-rule bg-raised py-1.5 pl-4 pr-1.5 text-[13px] shadow-lg">
          <span className="text-muted">Drag the pin onto the house</span>
          <button type="button" onClick={() => setMoving(null)} className="hit rounded-full px-3 py-1 text-ink hover:bg-band">Cancel</button>
          <button type="button" onClick={save} disabled={saving} className="rounded-full bg-info px-3.5 py-1 font-semibold text-white transition-transform active:scale-95 disabled:opacity-50">Save</button>
        </div>
      )}
    </div>
  );
}
