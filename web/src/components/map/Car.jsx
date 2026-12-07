/**
 * A car seen from above, nose up (D446): the map turns it to face the road. One drawing, five
 * builds: a sedan is long and narrow, an SUV wide, a hatchback short, a truck has a bed, a van a
 * long roof. Drawn, never a maker's logo.
 */
const BUILD = {
  sedan: { w: 15, h: 34, roof: [11, 15] },
  suv: { w: 18, h: 34, roof: [10, 17] },
  hatchback: { w: 16, h: 28, roof: [9, 15] },
  truck: { w: 18, h: 38, roof: [10, 9] },
  van: { w: 18, h: 38, roof: [9, 24] },
  ev_crossover: { w: 17, h: 35, roof: [11, 18] },
};

export function Car({ shape = 'suv', color = '#0a84ff', size = 28, className = '', title, ...rest }) {
  const b = BUILD[shape] ?? BUILD.suv;
  const x = (24 - b.w) / 2, y = (40 - b.h) / 2;
  const [roofTop, roofLen] = b.roof;
  return (
    <svg viewBox="0 0 24 40" width={size * 0.6} height={size} className={className} {...rest} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <ellipse cx="12" cy="21" rx={b.w / 2 + 1.5} ry={b.h / 2 + 1} fill="black" opacity="0.18" />
      <rect x={x} y={y} width={b.w} height={b.h} rx="5" fill={color} stroke="rgb(0 0 0 / 0.35)" strokeWidth="0.75" />
      {/* Windscreen, roof, rear window. */}
      <rect x={x + 2} y={y + roofTop - 4} width={b.w - 4} height="4" rx="1.5" fill="rgb(20 24 32 / 0.75)" />
      <rect x={x + 2.5} y={y + roofTop} width={b.w - 5} height={roofLen} rx="2" fill="white" opacity="0.18" />
      <rect x={x + 2} y={y + roofTop + roofLen} width={b.w - 4} height="3" rx="1.5" fill="rgb(20 24 32 / 0.6)" />
      {shape === 'truck' && <rect x={x + 2} y={y + roofTop + roofLen + 5} width={b.w - 4} height={b.h - roofTop - roofLen - 7} rx="1" fill="rgb(0 0 0 / 0.22)" />}
      {/* Headlights. */}
      <rect x={x + 2} y={y + 0.8} width="3" height="1.6" rx="0.8" fill="#fff8d6" />
      <rect x={x + b.w - 5} y={y + 0.8} width="3" height="1.6" rx="0.8" fill="#fff8d6" />
    </svg>
  );
}
