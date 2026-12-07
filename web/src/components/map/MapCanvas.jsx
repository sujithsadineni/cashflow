import { memo, useEffect, useRef, useState } from 'react';
import { STATES, STATE_LINES, NATION, WIDTH } from '../../lib/map/geo';
import { carColor } from '../../lib/map/cars';
import { Car } from './Car';
import { RoadLayer } from './RoadLayer';

/**
 * The map (D446), drawn as one SVG whose viewBox is the camera. Everything that should stay the
 * same size on screen (cars, dots, labels, lines) is sized in screen pixels times `upp`, the map
 * units one pixel covers at this zoom. Colours are tokens, so light and dark both work; the cars
 * are each person's own colour.
 */

const Land = memo(function Land({ counties }) {
  return (
    <g>
      {STATES.map((s) => <path key={s.id} d={s.d} className="fill-band" />)}
      {counties && <path d={counties} fill="none" className="stroke-rule" strokeWidth="0.6" vectorEffect="non-scaling-stroke" opacity="0.6" />}
      <path d={STATE_LINES} fill="none" className="stroke-rule-str" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <path d={NATION} fill="none" className="stroke-rule-str" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
    </g>
  );
});

function Plane({ x, y, angle, upp, color }) {
  const s = 26 * upp;
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${s / 24})`}>
      <path d="M0 -12 L2 -4 L11 1 L11 3.5 L2 1 L1.5 7 L4.5 9.5 L4.5 11 L0 9.6 L-4.5 11 L-4.5 9.5 L-1.5 7 L-2 1 L-11 3.5 L-11 1 L-2 -4 Z" fill={color} stroke="white" strokeWidth="0.8" />
    </g>
  );
}

function House({ x, y, upp, label }) {
  const s = 18 * upp;
  return (
    <g transform={`translate(${x} ${y})`}>
      <g transform={`scale(${s / 16}) translate(-8 -9)`}>
        <path d="M2 8 L8 2.5 L14 8 V15 H2 Z" className="fill-ink stroke-raised" strokeWidth="1.2" />
        <rect x="6.5" y="10.5" width="3" height="4.5" className="fill-raised" />
      </g>
      {/* Below the house: stop names sit above their dots, so the two don't collide. */}
      {label && <text y={20 * upp} textAnchor="middle" fontSize={11 * upp} className="fill-ink font-medium" paintOrder="stroke" strokeWidth={3 * upp} stroke="var(--color-paper)">{label}</text>}
    </g>
  );
}

/** A stop's label: its merchant (D447), cut to fit; the town is in the day's list. */
const label = (s) => {
  const name = s.merchants[0] ?? s.city;
  const short = name.length > 22 ? `${name.slice(0, 21)}…` : name;
  return s.merchants.length > 1 ? `${short} +${s.merchants.length - 1}` : short;
};

export function MapCanvas({ box, day, frame, people, homes, trail, counties, onStop, still }) {
  const ref = useRef(null);
  const [px, setPx] = useState(900);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setPx(e.contentRect.width || 900));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const upp = box.w / px;
  const person = (id) => people.find((p) => p.id === id);
  // Homes in the same town share one house (a statement's ZIP and a town's centre differ a little).
  const houses = [];
  for (const h of homes) if (h.pt && !houses.some((o) => o.town === `${h.city}|${h.state}` || Math.hypot(o.x - h.pt.x, o.y - h.pt.y) < 6 * upp)) houses.push({ ...h.pt, label: h.label, town: `${h.city}|${h.state}` });

  const view = `${box.x} ${box.y} ${box.w} ${box.h}`;
  // Land, then the roads (a canvas, D447), then everything that moves, all on one camera.
  return (
    <div className="relative" style={{ aspectRatio: `${WIDTH} / 610` }}>
    <svg viewBox={view} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 block h-full w-full" aria-hidden="true">
      <Land counties={counties} />
    </svg>
    <RoadLayer box={box} />
    <svg ref={ref} viewBox={view} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 block h-full w-full touch-none select-none" role="img"
      aria-label={day ? `Map of ${day.date}` : 'Map of the United States'}>

      {/* Earlier days this month: faint dots. */}
      {trail.map((s) => <circle key={s.key} cx={s.x} cy={s.y} r={3 * upp} className="fill-muted" opacity="0.35" />)}

      {/* Today's drives, along the roads, dashed so the car is seen following them; a flight is a dotted arc. */}
      {day?.legs.map((leg) => leg.pieces.filter((pc) => pc.kind === 'drive' || pc.kind === 'fly').map((pc, i) => {
        const color = carColor(person(leg.person_id));
        if (pc.kind === 'fly') {
          const mx = (pc.from.x + pc.to.x) / 2, my = (pc.from.y + pc.to.y) / 2 - Math.hypot(pc.to.x - pc.from.x, pc.to.y - pc.from.y) * 0.25;
          return <path key={`${leg.person_id}-${i}`} d={`M${pc.from.x},${pc.from.y} Q${mx},${my} ${pc.to.x},${pc.to.y}`} fill="none" stroke={color} strokeWidth={1.5 * upp} strokeDasharray={`${1 * upp} ${4 * upp}`} strokeLinecap="round" opacity="0.7" />;
        }
        return (
          <polyline key={`${leg.person_id}-${i}`} points={pc.way.pts.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={color}
            strokeWidth={3 * upp} strokeDasharray={`${6 * upp} ${4 * upp}`} strokeLinecap="round" strokeLinejoin="round" opacity="0.75" />
        );
      }))}

      {houses.map((h, i) => <House key={i} {...h} upp={upp} />)}

      {/* Today's stops: numbered in order, filled once the car has been. */}
      {day?.legs.map((leg, li) => {
        const car = frame?.cars.find((c) => c.person_id === leg.person_id);
        const color = carColor(person(leg.person_id));
        return leg.stops.map((s, i) => {
          const seen = still || (car?.visited ?? 0) > i;
          return (
            <g key={`${leg.person_id}-${i}`} transform={`translate(${s.x} ${s.y})`} className="cursor-pointer" onClick={() => onStop?.(leg.person_id, i)}>
              <circle r={9 * upp} fill={seen ? color : 'var(--color-raised)'} stroke={color} strokeWidth={2 * upp} />
              <text y={3.5 * upp} textAnchor="middle" fontSize={10 * upp} fontWeight="600" fill={seen ? 'white' : color}>{i + 1}</text>
              <text y={(li % 2 ? 22 : -14) * upp} textAnchor="middle" fontSize={11 * upp} className="fill-ink" paintOrder="stroke" strokeWidth={3 * upp} stroke="var(--color-paper)">{label(s)}</text>
            </g>
          );
        });
      })}

      {/* The cars (or planes), last so they're on top. */}
      {frame?.cars.map((c) => {
        const p = person(c.person_id);
        if (c.flying) return <Plane key={c.person_id} {...c} upp={upp} color={carColor(p)} />;
        const size = 30 * upp;
        return (
          <g key={c.person_id} transform={`translate(${c.x} ${c.y}) rotate(${c.angle ?? 0})`}>
            <Car shape={p?.car_shape ?? 'suv'} color={carColor(p)} size={size} x={-size * 0.3} y={-size / 2} />
          </g>
        );
      })}
    </svg>
    </div>
  );
}
