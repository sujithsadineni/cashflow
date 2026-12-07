import { useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { projectE5 } from '../../lib/map/geo';

/**
 * Roads under the map's marks (D447), offline: interstates always, state highways when zoomed to a
 * region, every street in the counties the household spends in when zoomed to a town. Drawn on a
 * canvas (tens of thousands of streets are too many for SVG), with the same camera as the SVG
 * above it. A layer is fetched and turned into map-space paths once, when it's first in view.
 * Colours come from the theme's tokens, read at draw time, so light and dark both work.
 */

const STATE_W = 260; // map units across: below this, state highways
const COUNTY_W = 48; // below this, every street

const built = new Map(); // layer name → Promise<{ primary, secondary, ramp, local: Path2D }>
function layerPaths(name) {
  if (!built.has(name)) {
    built.set(name, api.map.roadLayer(name).then((layer) => {
      const out = {};
      for (const [cls, lines] of Object.entries(layer.lines)) {
        const p = new Path2D();
        for (const flat of lines) {
          let started = false;
          for (let i = 0; i < flat.length; i += 2) {
            const xy = projectE5(flat[i], flat[i + 1]);
            if (!xy) { started = false; continue; }
            if (started) p.lineTo(xy[0], xy[1]); else { p.moveTo(xy[0], xy[1]); started = true; }
          }
        }
        out[cls] = p;
      }
      return out;
    }).catch(() => null));
  }
  return built.get(name);
}

/** A layer's box on the map, from its corners in 1e-5 degrees. */
function mapBox([x0, y0, x1, y1]) {
  const pts = [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]].map(([x, y]) => projectE5(x, y)).filter(Boolean);
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
const overlaps = (b, v) => b && b.x0 < v.x + v.w && b.x1 > v.x && b.y0 < v.y + v.h && b.y1 > v.y;

const css = (el, name) => getComputedStyle(el).getPropertyValue(name).trim();

export function RoadLayer({ box }) {
  const ref = useRef(null);
  const [index, setIndex] = useState(null);
  const [ready, setReady] = useState({}); // name → paths, as they arrive
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    let live = true;
    api.map.roads().then((r) => live && setIndex(r.layers.map((l) => ({ ...l, mbox: mapBox(l.box) })))).catch(() => live && setIndex([]));
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Which layers this view wants; fetch the ones not here yet.
  const wanted = (index ?? []).filter((l) => l.name === 'us'
    || (l.state && box.w < STATE_W && overlaps(l.mbox, box))
    || (l.county && box.w < COUNTY_W && overlaps(l.mbox, box))).map((l) => l.name);
  const key = wanted.join(',');
  useEffect(() => {
    let live = true;
    for (const name of key ? key.split(',') : []) layerPaths(name).then((p) => live && p && setReady((r) => (r[name] ? r : { ...r, [name]: p })));
    return () => { live = false; };
  }, [key]);

  // Draw: the same camera as the SVG, line widths in screen pixels.
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(size.w * dpr)) { canvas.width = Math.round(size.w * dpr); canvas.height = Math.round(size.h * dpr); }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // The SVG's preserveAspectRatio="xMidYMid slice": fill, centred.
    const cw = size.w * dpr, ch = size.h * dpr;
    const k = Math.max(cw / box.w, ch / box.h);
    ctx.setTransform(k, 0, 0, k, (cw - box.w * k) / 2 - box.x * k, (ch - box.h * k) / 2 - box.y * k);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const px = (n) => (n * dpr) / k;
    const zoomed = box.w < COUNTY_W;
    const style = {
      local: [css(canvas, '--color-rule-str'), zoomed ? 1 : 0.6, 0.9],
      ramp: [css(canvas, '--color-muted'), 1.2, 0.6],
      secondary: [css(canvas, '--color-muted'), zoomed ? 2 : 1, 0.55],
      primary: [css(canvas, '--color-ink'), zoomed ? 3 : box.w < STATE_W ? 1.6 : 0.8, zoomed ? 0.45 : 0.35],
    };
    // Local streets first, highways on top; the country-wide layer under everything.
    const order = wanted.filter((n) => ready[n]).sort((a, b) => (a === 'us' ? -1 : b === 'us' ? 1 : 0));
    for (const cls of ['local', 'ramp', 'secondary', 'primary']) {
      const [color, width, alpha] = style[cls];
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = px(width);
      for (const name of order) { const p = ready[name][cls]; if (p) ctx.stroke(p); }
    }
    ctx.globalAlpha = 1;
  });

  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />;
}
