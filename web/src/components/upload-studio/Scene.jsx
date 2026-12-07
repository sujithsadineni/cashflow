import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { formatMoney } from '../../api';
import { MerchantAvatar } from '../ui/MerchantAvatar';
import { CardFace } from '../cards/CardCarousel';
import { STATIONS, ROWS, CATEGORIES, FIGURES } from './script';

/**
 * The pieces of the upload story (see script.js): the sheet, the six boxes, the lane under them,
 * the statement's own view and the month it lands in. Pure pictures of a screen state: no fetches,
 * no timers of their own beyond a count-up. `still` (Reduce Motion) shows every end state at once.
 */

const loop = (duration, delay = 0) => ({ duration, delay, repeat: Infinity, ease: 'easeInOut' });
const SPRING = { type: 'spring', stiffness: 320, damping: 30 };

const TILE = {
  waiting: 'bg-band text-faint',
  active: 'bg-info/12 text-info',
  done: 'bg-info/12 text-info',
  warn: 'bg-warn/15 text-warn',
  ask: 'bg-warn/15 text-warn',
  stop: 'bg-spend/12 text-spend',
  skip: 'bg-band text-faint',
  off: 'bg-band text-faint',
};
const BOX = {
  waiting: 'border-rule',
  active: 'border-info/40 bg-info/5',
  done: 'border-rule',
  warn: 'border-warn/40 bg-warn/5',
  ask: 'border-warn/40 bg-warn/5',
  stop: 'border-spend/40 bg-spend/5',
  skip: 'border-rule opacity-70',
  off: 'border-rule opacity-45',
};
const NOTE = { stop: 'text-spend', warn: 'text-warn', ask: 'text-warn' };

/* ---------------- the six boxes ---------------- */

// Look 'objects': real things, line-drawn.
// Duotone: a soft fill under each object's outline.
const DUO = {
  upload: <path d="M3 11h4l1 2h4l1-2h4v5H3z" />,
  open: <circle cx="6.5" cy="10" r="3" />,
  find: <path d="M3 8l7-4 7 4z" />,
  rows: <rect x="3" y="4.5" width="14" height="11" rx="1" />,
  sort: <path d="M3 3h6.5l7.5 7.5-6.5 6.5L3 9.5z" />,
  totals: <path d="M5 2.5h10v15l-2-1.5-1.5 1.5L10 16l-1.5 1.5L7 16l-2 1.5z" />,
};

function ObjectIcon({ id, working, k = 1, duo = false }) {
  const under = duo && <g fill="currentColor" stroke="none" opacity="0.28">{DUO[id]}</g>;
  return <>{under}<ObjectLines id={id} working={working} k={k} /></>;
}

function ObjectLines({ id, working, k }) {
  switch (id) {
    case 'upload': // an in-tray, the arrow dropping into it
      return (<><path d="M3 11h4l1 2h4l1-2h4v5H3z" /><motion.g animate={working ? { y: [-2 * k, 1 * k, -2 * k] } : { y: 0 }} transition={working ? loop(1.1) : {}}><path d="M10 3v6M7.5 6.5 10 9l2.5-2.5" /></motion.g></>);
    case 'open': // a key, turning
      return (<motion.g style={{ originX: '7px', originY: '10px' }} animate={working ? { rotate: [0, -25 * k, 0] } : { rotate: 0 }} transition={working ? loop(1.2) : {}}><circle cx="6.5" cy="10" r="3" /><path d="M9.5 10H17M14 10v2.5M16.5 10v2" /></motion.g>);
    case 'find': // the bank, its roof lighting up
      return (<><motion.path d="M3 8l7-4 7 4z" animate={working ? { opacity: [0.3, 1, 0.3] } : { opacity: 1 }} transition={working ? loop(1.3) : {}} /><path d="M5 9.5v4.5M8.5 9.5v4.5M11.5 9.5v4.5M15 9.5v4.5M3 16h14" /></>);
    case 'rows': // a barcode under a scan line
      return (<><path d="M4 5v10M6.5 5v10M8.5 5v10M11.5 5v10M13.5 5v10M16 5v10" strokeWidth="1.3" /><motion.path d="M2.5 10h15" className="text-info" animate={working ? { y: [-5, 5, -5] } : { opacity: 0 }} transition={working ? loop(1.3) : {}} /></>);
    case 'sort': // a tag, swinging
      return (<motion.g style={{ originX: '4px', originY: '4px' }} animate={working ? { rotate: [0, 12 * k, 0] } : { rotate: 0 }} transition={working ? loop(1.1) : {}}><path d="M3 3h6.5l7.5 7.5-6.5 6.5L3 9.5z" /><circle cx="6.5" cy="6.5" r="1.2" /></motion.g>);
    default: // a receipt, its lines printing
      return (<><path d="M5 2.5h10v15l-2-1.5-1.5 1.5L10 16l-1.5 1.5L7 16l-2 1.5z" /><motion.path d="M7.5 7h5M7.5 10h5M7.5 13h3" animate={working ? { opacity: [0.2, 1, 0.2] } : { opacity: 1 }} transition={working ? loop(1) : {}} /></>);
  }
}

// Look 'solid': filled shapes; the working one breathes.
function SolidIcon({ id }) {
  const f = { fill: 'currentColor', stroke: 'none' };
  switch (id) {
    case 'upload': return (<><path {...f} d="M5.5 15.5a3.8 3.8 0 0 1-.4-7.6A5 5 0 0 1 14.8 7a3.3 3.3 0 0 1 .2 8.5z" /><path d="M10 13V8.5M8 10.3 10 8.3l2 2" className="stroke-paper" strokeWidth="1.5" /></>);
    case 'open': return (<><path d="M6.5 9V6.5a3.5 3.5 0 0 1 6.8-1.2" strokeWidth="2" /><rect {...f} x="4" y="9" width="12" height="9" rx="2" /></>);
    case 'find': return (<><rect {...f} x="2" y="4.5" width="16" height="11" rx="2" /><path d="M2 8h16" className="stroke-paper" strokeWidth="1.8" /><rect x="4.5" y="11" width="4" height="2" rx="0.6" className="fill-paper" stroke="none" /></>);
    case 'rows': return (<><rect {...f} x="3" y="4" width="14" height="3" rx="1.5" /><rect {...f} x="3" y="8.5" width="10" height="3" rx="1.5" /><rect {...f} x="3" y="13" width="12" height="3" rx="1.5" /></>);
    case 'sort': return (<><rect {...f} x="3" y="3" width="6" height="6" rx="1.5" /><rect {...f} x="11" y="3" width="6" height="6" rx="1.5" opacity="0.55" /><rect {...f} x="3" y="11" width="6" height="6" rx="1.5" opacity="0.55" /><rect {...f} x="11" y="11" width="6" height="6" rx="1.5" /></>);
    default: return (<><circle {...f} cx="10" cy="10" r="7.5" /><path d="M6.8 8.5h6.4M6.8 11.5h6.4" className="stroke-paper" strokeWidth="1.8" /></>);
  }
}

const SHAPE = { line: 'rounded-lg', objects: 'rounded-[10px]', rings: 'rounded-full', solid: 'rounded-xl', 'objects-duo': 'rounded-[10px]', 'objects-tile': 'rounded-xl', 'objects-lively': 'rounded-[10px]' };
// Tile take: the tile itself fills with the state's colour, the object drawn in paper on it.
const TILE_SOLID = { ...TILE, active: 'bg-info text-paper', done: 'bg-info text-paper', warn: 'bg-warn text-paper', ask: 'bg-warn text-paper', stop: 'bg-spend text-paper' };

function StationIcon({ id, status, still, look = 'line', n }) {
  const working = status === 'active' && !still;
  if (look === 'rings' && !['done', 'stop', 'skip', 'ask', 'warn'].includes(status)) {
    return (<text x="10" y="14.2" textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor" stroke="none">{n}</text>);
  }
  if (status === 'done') return <motion.path d="m5 10.5 3.2 3.2L15 6.8" strokeWidth="2.2" initial={look === 'objects-lively' && !still ? { pathLength: 0 } : false} animate={{ pathLength: 1 }} transition={{ duration: 0.35 }} />;
  if (status === 'stop') return <path d="M6 6l8 8M14 6l-8 8" strokeWidth="2.2" />;
  if (status === 'skip') return <path d="M6 10h8" strokeWidth="2.2" />;
  if (status === 'ask' || status === 'warn') return <><path d="M10 5.5v5.5" strokeWidth="2.2" /><path d="M10 14.2v.3" strokeWidth="2.6" /></>;
  if (look.startsWith('objects')) return <ObjectIcon id={id} working={working} k={look === 'objects-lively' ? 1.8 : 1} duo={look === 'objects-duo'} />;
  if (look === 'solid') {
    return (<motion.g style={{ originX: '10px', originY: '10px' }} animate={working ? { scale: [0.86, 1, 0.86] } : { scale: 1 }} transition={working ? loop(1.2) : {}}><SolidIcon id={id} /></motion.g>);
  }
  switch (id) {
    case 'upload':
      return (<><path d="M4 12.5v3h12v-3" /><motion.g animate={working ? { y: [2, -2, 2] } : { y: 0 }} transition={working ? loop(1.1) : {}}><path d="M10 12V4.5M6.8 7.6 10 4.5l3.2 3.1" /></motion.g></>);
    case 'open':
      return (<><path d="M5.5 2.5h6l3 3v12h-9z" /><motion.path d="M11.5 2.5v3h3" animate={working ? { opacity: [0.2, 1, 0.2] } : { opacity: 1 }} transition={working ? loop(1.2) : {}} /></>);
    case 'find':
      return (<><rect x="2" y="5" width="12" height="8.5" rx="1.6" /><motion.g animate={working ? { x: [-5, 0, -5] } : { x: 0 }} transition={working ? loop(1.4) : {}}><circle cx="14" cy="12.5" r="2.8" /><path d="m16.1 14.6 2 2" /></motion.g></>);
    case 'rows':
      return (<><path d="M5 6h10M5 10h10M5 14h7" /><motion.path d="M3 4h14" animate={working ? { y: [0, 12, 0] } : { y: 0, opacity: 0 }} transition={working ? loop(1.3) : {}} /></>);
    case 'sort':
      return (<><path d="M4 6h12M4 10h8M4 14h5" /><motion.circle cx="15" cy="14" r="1.6" animate={working ? { x: [-6, 0, -6] } : { x: 0 }} transition={working ? loop(1.2) : {}} /></>);
    default: // totals
      return (<><path d="M14 4.5H6l4.5 5.5L6 15.5h8" /></>);
  }
}

/** `anchor`: { id, ref, onClick } puts a popup's anchor (and a click) on one box: the stop's password, the card question. */
export function Stations({ stations, phone, still, anchor = null, look = 'line' }) {
  return (
    <ol className={phone ? 'flex flex-col gap-1' : 'grid min-w-0 flex-1 grid-cols-3 gap-2 @5xl:grid-cols-6'}>
      {STATIONS.map(({ id, label }, i) => {
        const { status, note, title } = stations[id];
        const anchored = anchor?.id === id;
        return (
          // A plain <li>, not motion.li: motion keeps the ref a box had when it mounted, and a box
          // becomes the anchor later (when the read stops on it). React re-attaches a plain one.
          <li key={id} ref={anchored ? anchor.ref : undefined} title={title ?? undefined}
            onClick={anchored && anchor.onClick ? (e) => { e.stopPropagation(); anchor.onClick(); } : undefined}
            className={`flex min-w-0 items-center gap-2.5 rounded-xl ${phone ? 'px-1 py-1' : `border px-2.5 py-2 ${BOX[status]}`} ${anchored && anchor.onClick ? 'cursor-pointer' : ''} transition-colors duration-300`}>
            {/* Lively take: a box pops as it finishes (keyed by status so it plays once per change). */}
            <motion.span key={look === 'objects-lively' ? status : 'tile'} initial={look === 'objects-lively' && !still && status !== 'waiting' ? { scale: 0.7 } : false}
              animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 14 }}
              className={`relative flex size-8 shrink-0 items-center justify-center ${SHAPE[look]} ${(look === 'objects-tile' ? TILE_SOLID : TILE)[status]} transition-colors duration-300`}>
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <StationIcon id={id} status={status} still={still} look={look} n={i + 1} />
              </svg>
              {status === 'active' && !still && (look === 'rings' ? (
                // a quarter-arc running round the circle
                <motion.svg className="absolute inset-0 text-info" viewBox="0 0 32 32" animate={{ rotate: 360 }} transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }} aria-hidden="true">
                  <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="22 70" />
                </motion.svg>
              ) : (
                <motion.span className={`absolute inset-0 ${SHAPE[look]} ring-2 ${look === 'objects-tile' ? 'ring-info/30 ring-offset-2 ring-offset-raised' : 'ring-info/40'}`} animate={look === 'objects-lively' ? { opacity: [0.2, 0.9, 0.2], scale: [1, 1.15, 1] } : { opacity: [0.2, 0.9, 0.2] }} transition={loop(1.4)} />
              ))}
            </motion.span>
            <span className="min-w-0">
              <span className={`block truncate text-[13px] ${status === 'waiting' || status === 'off' ? 'text-faint' : 'text-ink'}`}>{label}</span>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={`${status}-${note}`} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  className={`block truncate text-[11.5px] ${NOTE[status] ?? 'text-muted'}`}>
                  {status === 'active' ? 'Working…' : note ?? (status === 'waiting' ? ' ' : '')}
                </motion.span>
              </AnimatePresence>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------------- the sheet ---------------- */

function Padlock({ open, shake, busy, still }) {
  return (
    <motion.svg width="30" height="34" viewBox="0 0 30 34" fill="none" aria-label={open ? 'Unlocked' : 'Locked'}
      animate={shake && !still ? { x: [0, -5, 5, -4, 4, 0] } : { x: 0 }} transition={{ duration: 0.45 }}>
      <motion.path d="M8 15V10a7 7 0 0 1 14 0v5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"
        animate={open ? { y: -5, rotate: -18 } : busy && !still ? { y: [0, -2, 0] } : { y: 0, rotate: 0 }}
        style={{ originX: '22px', originY: '15px' }} transition={busy ? loop(0.5) : SPRING} />
      <rect x="4" y="15" width="22" height="16" rx="3.5" fill="currentColor" />
      <circle cx="15" cy="22.5" r="2.2" className="fill-paper" />
    </motion.svg>
  );
}

/** The file as a small page. Every box acts on it; in the dialog the same element (layoutId) is the page. */
export function Sheet({ sheet, stations = {}, lane, still, big = false }) {
  const st = (id) => stations[id]?.status;
  const lines = big ? 14 : 7;
  const w = big ? 'w-full max-w-[320px] aspect-[8.5/11]' : 'w-[74px] h-[96px]';
  return (
    <motion.div layoutId={still ? undefined : 'sheet'} transition={{ type: 'spring', stiffness: 170, damping: 24 }}
      className={`relative shrink-0 overflow-hidden rounded-md border border-rule bg-paper shadow-sm ${w}`}>
      {/* header: the bank's mark once Find the card has it */}
      <div className={`flex items-center gap-1.5 ${big ? 'px-5 pt-5' : 'px-2 pt-2'}`}>
        <AnimatePresence mode="wait">
          {sheet.bank && sheet.bank !== '?' ? (
            <motion.span key="bank" initial={{ scale: 0.4, opacity: 0, y: -6 }} animate={{ scale: 1, opacity: 1, y: 0 }} transition={SPRING}>
              <MerchantAvatar merchant={sheet.bank} size={big ? 22 : 13} clickable={false} />
            </motion.span>
          ) : sheet.bank === '?' ? (
            <motion.span key="q" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING}
              className={`flex items-center justify-center rounded-full bg-warn/20 font-medium text-warn ${big ? 'size-[22px] text-xs' : 'size-[13px] text-[8px]'}`}>?</motion.span>
          ) : (
            <span className={`rounded-full bg-band ${big ? 'size-[22px]' : 'size-[13px]'}`} />
          )}
        </AnimatePresence>
        <span className={`h-1.5 flex-1 rounded-full bg-band ${big ? 'max-w-[45%]' : ''}`} />
      </div>

      {/* body: lines (a page), a grid (a CSV), or nothing it can read */}
      <div className={`${big ? 'space-y-2.5 px-5 pt-5' : 'space-y-1.5 px-2 pt-2.5'}`}>
        {sheet.kind === 'other' ? (
          <div className="pt-3 text-center font-mono text-[10px] text-faint">TXT</div>
        ) : Array.from({ length: lines }, (_, i) => {
          const row = ROWS[i % ROWS.length];
          const sorting = st('sort') === 'active' || st('sort') === 'done' || big;
          const color = sorting && row.category ? CATEGORIES[row.category] : 'bg-band';
          return (
            <div key={i} className="flex items-center gap-1">
              {sheet.kind === 'csv' && <span className="h-1 w-2 rounded-sm bg-band" />}
              <motion.span className={`h-1 rounded-full ${color}`} style={{ width: `${55 + ((i * 17) % 35)}%` }}
                animate={{ opacity: sorting ? 0.85 : 1 }} transition={{ delay: still ? 0 : i * 0.08 }} />
              {sheet.kind === 'csv' && <span className="ml-auto h-1 w-2 rounded-sm bg-band" />}
            </div>
          );
        })}
      </div>

      {/* Open: the corner folding back */}
      {st('open') === 'active' && !still && (
        <motion.span className="absolute right-0 top-0 size-4 bg-band" style={{ clipPath: 'polygon(0 0, 100% 100%, 0 100%)' }}
          animate={{ opacity: [0, 1, 0] }} transition={loop(1.1)} />
      )}
      {/* Find the card: the magnifier over the header */}
      {st('find') === 'active' && !still && (
        <motion.span className="absolute top-1 size-5 rounded-full border-2 border-info" animate={{ x: [0, 46, 0] }} transition={loop(1.4)} />
      )}
      {/* Read rows: the scan line */}
      {st('rows') === 'active' && !still && (
        <motion.span className="absolute inset-x-0 h-0.5 bg-info shadow-[0_0_8px] shadow-info" animate={{ top: ['18%', '95%', '18%'] }} transition={loop(1.6)} />
      )}
      {/* Upload: the bar along the foot */}
      {st('upload') === 'active' && (
        <motion.span className="absolute bottom-0 left-0 h-1 bg-info" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ duration: still ? 0 : 0.9 }} />
      )}
      {/* A padlock over the page while it's locked */}
      <AnimatePresence>
        {sheet.locked && (
          <motion.div key="lock" initial={{ opacity: 0, y: -10, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.9 }}
            transition={SPRING} className="absolute inset-0 flex items-center justify-center bg-paper/70 text-warn">
            <Padlock open={lane?.state === 'open'} shake={lane?.state === 'wrong'} busy={lane?.state === 'busy'} still={still} />
          </motion.div>
        )}
      </AnimatePresence>
      {/* Read by Claude: a spark in its corner */}
      {sheet.claude && (
        <motion.span className="absolute bottom-1 right-1 text-info" initial={{ scale: 0 }} animate={{ scale: 1, rotate: still ? 0 : [0, 20, 0] }} transition={{ duration: 0.6 }}>
          <svg width={big ? 18 : 12} height={big ? 18 : 12} viewBox="0 0 20 20" fill="currentColor" aria-label="Read by Claude"><path d="M10 1l2.2 6.8L19 10l-6.8 2.2L10 19l-2.2-6.8L1 10l6.8-2.2z" /></svg>
        </motion.span>
      )}
    </motion.div>
  );
}

/* ---------------- the lane: the one place for a question, a meter or a stop ---------------- */

function ActionButton({ id, label, waitingFor, onAction, primary, danger }) {
  const hint = waitingFor === id;
  return (
    <button type="button" onClick={() => onAction(id)}
      className={`relative shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
        danger ? 'text-spend hover:bg-spend/10' : primary ? 'bg-ink text-paper hover:bg-ink/90' : 'bg-band text-ink hover:bg-rule'}`}>
      {label}
      {hint && <motion.span className="pointer-events-none absolute -inset-1 rounded-full ring-2 ring-info" animate={{ opacity: [0.2, 1, 0.2] }} transition={loop(1.1)} />}
    </button>
  );
}

export function CountUp({ cents, still, ms = 900, sign = false }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (still) return undefined;
    let raf; const t0 = performance.now();
    const tickFrame = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      setShown(Math.round(cents * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tickFrame);
    };
    raf = requestAnimationFrame(tickFrame);
    return () => cancelAnimationFrame(raf);
  }, [cents, still, ms]);
  return <span className="tnum font-mono">{formatMoney(still ? cents : shown, { showSign: sign })}</span>;
}

function SortBars({ still }) {
  const counts = Object.keys(CATEGORIES).map((c) => ({ c, n: ROWS.filter((r) => r.category === c).length })).filter((x) => x.n);
  const unsorted = ROWS.filter((r) => !r.category).length;
  return (
    <div className="min-w-0 flex-1">
      <div className="flex h-2.5 overflow-hidden rounded-full bg-band">
        {counts.map(({ c, n }, i) => (
          <motion.span key={c} className={`${CATEGORIES[c]} h-full`} initial={{ width: 0 }} animate={{ width: `${(n / ROWS.length) * 100}%` }}
            transition={{ delay: still ? 0 : 0.12 * i, duration: still ? 0 : 0.4 }} />
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-muted">
        {counts.map(({ c, n }, i) => (
          <motion.span key={c} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: still ? 0 : 0.12 * i }} className="flex items-center gap-1">
            <span className={`size-2 rounded-full ${CATEGORIES[c]}`} />{c} <span className="tnum">{n}</span>
          </motion.span>
        ))}
        {unsorted > 0 && <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-band ring-1 ring-rule" />Left for you <span className="tnum">{unsorted}</span></span>}
      </div>
    </div>
  );
}

function RowsCounter({ of, still }) {
  const [counted, setN] = useState(0);
  const n = still ? of : counted;
  useEffect(() => {
    if (still) return undefined;
    let i = 0; const id = setInterval(() => { i += 1; setN(i); if (i >= of) clearInterval(id); }, 70);
    return () => clearInterval(id);
  }, [of, still]);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <div className="flex -space-x-1">
        {ROWS.slice(0, Math.min(n, 8)).map((r, i) => (
          <motion.span key={i} initial={{ x: -24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} className="h-5 w-7 rounded border border-rule bg-raised" />
        ))}
      </div>
      <span className="text-[13px] text-ink"><span className="tnum font-mono">{n}</span> rows peeled off the page</span>
    </div>
  );
}

export function Lane({ lane, waitingFor, onAction, still, phone }) {
  if (!lane) return null;
  const wrap = 'mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-band/60 px-4 py-3';
  const btn = { waitingFor, onAction };
  let body = null;
  switch (lane.kind) {
    case 'card':
      body = (
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <motion.div initial={{ x: -30, rotate: -8, opacity: 0 }} animate={{ x: 0, rotate: 0, opacity: 1 }} transition={SPRING}
            className="h-[34px] w-[54px] shrink-0 overflow-hidden rounded-[5px] shadow-sm">
            <div className="origin-top-left scale-[0.14]"><CardFace account={lane.card} /></div>
          </motion.div>
          <span className="min-w-0 text-[13px] text-ink">Found <b className="font-medium">{lane.card.name}</b> <span className="tnum text-muted">···{lane.card.mask}</span> <span className="text-muted">· {lane.card.issuer}</span></span>
        </div>
      );
      break;
    case 'lock': {
      const wrong = lane.state === 'wrong';
      if (lane.state === 'open') {
        body = <p className="flex-1 text-[13px] text-ink">{lane.remembered ? 'Opened with a password remembered on this computer.' : 'Unlocked. Remembered on this computer, encrypted.'}</p>;
        break;
      }
      body = (
        <div className={`flex min-w-0 flex-1 ${phone ? 'flex-col items-stretch' : 'items-center'} gap-3`}>
          <p className="shrink-0 text-[13px] text-ink">This PDF has a password</p>
          <motion.div className={`flex min-w-[180px] flex-1 items-center rounded-lg border bg-raised px-3 py-1.5 ${wrong ? 'border-spend/60' : 'border-rule'}`}
            animate={wrong && !still ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }} transition={{ duration: 0.4 }}>
            <input readOnly aria-label="PDF password" value={lane.typed ? '•'.repeat(lane.typed.length) : ''} placeholder="Password"
              className="min-w-0 flex-1 bg-transparent text-[14px] text-ink placeholder:text-faint focus-visible:outline-none" />
          </motion.div>
          <ActionButton id="unlock" label={lane.state === 'busy' ? 'Unlocking…' : 'Unlock'} primary {...btn} />
          {wrong && <motion.p initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} className="basis-full text-[12.5px] text-spend">That password didn’t open it. Check it and try again.</motion.p>}
        </div>
      );
      break;
    }
    case 'offer':
      body = (
        <div className={`flex min-w-0 flex-1 ${phone ? 'flex-col items-stretch' : 'items-center'} gap-3`}>
          <p className="min-w-0 flex-1 text-[13px] text-ink">Not a bank the free reader knows yet
            <span className="text-muted"> · Claude can read it: its transaction pages go to Anthropic, a few cents. Only if you say so.</span></p>
          <div className="flex shrink-0 gap-2"><ActionButton id="later" label="Not now" {...btn} /><ActionButton id="claude" label="Read with Claude" primary {...btn} /></div>
        </div>
      );
      break;
    case 'claude':
      body = (
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="relative h-8 w-16 shrink-0">
            {Array.from({ length: lane.total }, (_, i) => (
              <motion.span key={i} className={`absolute top-1 h-6 w-[18px] rounded-[3px] border border-rule bg-paper ${i < lane.sent ? '' : 'opacity-40'}`}
                style={{ left: i * 10 }} animate={i < lane.sent && !still ? { x: [0, 30, 30], opacity: [1, 0, 0] } : {}} transition={loop(1.6, i * 0.25)} />
            ))}
          </div>
          <span className="text-[13px] text-ink">{lane.sent > 0 ? <>Sent <span className="tnum">{lane.sent}</span> of <span className="tnum">{lane.total}</span> pages to Claude · about {formatMoney(lane.cost)}</> : 'Sending the transaction pages to Claude…'}</span>
        </div>
      );
      break;
    case 'rows':
      body = <RowsCounter of={lane.of} still={still} />;
      break;
    case 'sort':
      body = <SortBars still={still} />;
      break;
    case 'totals': {
      const apart = lane.printed - lane.sum;
      body = (
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
          <motion.span animate={{ x: lane.settled || still ? 0 : [-14, 0] }} className="text-muted">Printed <span className="tnum font-mono text-ink">{formatMoney(lane.printed)}</span></motion.span>
          <motion.span animate={{ scale: lane.settled ? [1.3, 1] : 1 }} className={apart ? 'text-warn' : 'text-info'}>{lane.settled ? (apart ? '≠' : '=') : '…'}</motion.span>
          <motion.span animate={{ x: lane.settled || still ? 0 : [14, 0] }} className="text-muted">Rows add to <span className="tnum font-mono text-ink">{formatMoney(lane.sum)}</span></motion.span>
          {lane.settled && apart !== 0 && <span className="text-warn"><span className="tnum">{formatMoney(apart)}</span> apart · Review shows where</span>}
        </div>
      );
      break;
    }
    case 'dup':
      body = (
        <p className="flex-1 text-[13px] text-ink">Already on file: <b className="font-medium">{lane.card.name}</b> <span className="tnum text-muted">···{lane.card.mask}</span>, {lane.month}. Showing it…</p>
      );
      break;
    case 'stop':
      body = (
        <div className={`flex min-w-0 flex-1 ${phone ? 'flex-col items-stretch' : 'items-center'} gap-3`}>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] text-ink">{lane.title}</p>
            <p className="text-[12.5px] text-muted">{lane.message}</p>
          </div>
          <div className="flex shrink-0 gap-2">{lane.actions.map((a, i) => <ActionButton key={a.id} id={a.id} label={a.label} primary={i === 0 && !a.danger} danger={a.danger} {...btn} />)}</div>
        </div>
      );
      break;
    default:
  }
  return (
    <AnimatePresence mode="wait">
      <motion.div key={lane.kind} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
        transition={{ duration: still ? 0 : 0.3 }} className="overflow-hidden">
        <div className={wrap}>{body}</div>
      </motion.div>
    </AnimatePresence>
  );
}

/* ---------------- several files: the queue and the summary ---------------- */

const CHIP = { waiting: 'text-faint', reading: 'text-info', done: 'text-info', needs: 'text-warn' };
const CHIP_MARK = { waiting: '·', reading: '…', done: '✓', needs: '!' };

export function Queue({ queue, still }) {
  if (!queue) return null;
  return (
    <div className="mb-3 flex flex-wrap gap-2">
      {queue.map((f, i) => (
        <motion.span key={f.name} initial={{ y: -16, opacity: 0, rotate: -4 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ ...SPRING, delay: still ? 0 : i * 0.12 }}
          className={`flex items-center gap-2 rounded-full border px-3 py-1 text-[12.5px] ${f.status === 'reading' ? 'border-info/40 bg-info/5' : f.status === 'needs' ? 'border-warn/40 bg-warn/5' : 'border-rule bg-raised'}`}>
          <span className={`tnum w-3 text-center font-medium ${CHIP[f.status]}`}>{CHIP_MARK[f.status]}</span>
          <span className="max-w-[180px] truncate text-ink">{f.name}</span>
          <span className="tnum text-faint">{i + 1}/{queue.length}</span>
        </motion.span>
      ))}
    </div>
  );
}

function SummaryRow({ s, i, still, phone }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: still ? 0 : i * 0.1 }}
      className={`flex ${phone ? 'flex-col items-start' : 'items-center'} gap-3 rounded-2xl border border-rule bg-raised px-4 py-3`}>
      <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${s.status === 'done' ? 'bg-info/12 text-info' : 'bg-warn/15 text-warn'}`}>{s.status === 'done' ? '✓' : '!'}</span>
      <div className="min-w-0 flex-1"><p className="truncate text-[14px] text-ink">{s.name}</p><p className="text-[12.5px] text-muted">{s.note}</p></div>
      <span className="rounded-full bg-band px-3 py-1 text-[12.5px] text-ink">{s.status === 'done' ? 'Review' : 'Read with Claude…'}</span>
    </motion.div>
  );
}

/** What happened to each file, in two groups: the ones that need the person first, then the ones read. */
export function Summary({ summary, still, phone }) {
  if (!summary) return null;
  const groups = [['Needs you', summary.filter((s) => s.status === 'needs')], ['Read · ready to review', summary.filter((s) => s.status === 'done')]];
  let n = 0;
  return (
    <div className="mt-4 space-y-4">
      {groups.filter(([, rows]) => rows.length).map(([title, rows]) => (
        <div key={title} className="space-y-2">
          <p className="text-[12.5px] text-muted">{title}</p>
          {rows.map((s) => <SummaryRow key={s.name} s={s} i={n++} still={still} phone={phone} />)}
        </div>
      ))}
    </div>
  );
}

/* ---------------- the statement's own view ---------------- */

const METHOD = { free: 'Read on this computer, free', claude: 'Read by Claude · 2 of 3 pages sent · about $0.02', csv: 'A CSV, read on this computer' };

export function Dialog({ dialog, sheet, file, waitingFor, onAction, still, phone }) {
  const { method, card, ask, results, approved, mismatch } = dialog;
  const btn = { waitingFor, onAction };
  const confirmed = ask === 'approve' || approved;
  return (
    <motion.div className="absolute inset-0 z-20 flex items-stretch justify-center bg-ink/25 p-3 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 18, opacity: 0 }} transition={SPRING}
        className="flex w-full max-w-5xl flex-col overflow-hidden rounded-[20px] border border-rule bg-raised shadow-xl">
        <header className="flex items-center gap-3 border-b border-rule px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] text-ink">{confirmed ? `${card.name} ···${card.mask} · October 2026` : file.name}</p>
            <p className="truncate text-[12.5px] text-muted">{METHOD[method]}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-[12.5px] ${confirmed ? 'bg-info/12 text-info' : 'bg-warn/15 text-warn'}`}>{confirmed ? `✓ ···${card.mask}` : 'Pick its card'}</span>
        </header>

        <div className={`flex min-h-0 flex-1 ${phone ? 'flex-col overflow-y-auto' : ''}`}>
          {!phone && (
            <div className="flex w-[38%] shrink-0 items-start justify-center overflow-hidden border-r border-rule bg-band/50 p-5">
              <Sheet sheet={sheet} still={still} big />
            </div>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-5">
            {/* The one question, at the top */}
            <AnimatePresence mode="wait">
              {ask && ask !== 'approve' && (
                <motion.div key={ask} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="rounded-xl border border-warn/40 bg-warn/5 p-4">
                  {ask === 'confirm' && (<>
                    <p className="text-[15px] text-ink">This looks like <b className="font-medium">{card.name}</b> <span className="tnum">···{card.mask}</span>. Right?</p>
                    <div className="mt-3 flex gap-2"><ActionButton id="yes" label="Yes, that’s it" primary {...btn} /><ActionButton id="no" label="No, something else" {...btn} /></div>
                  </>)}
                  {ask === 'create' && (<>
                    <p className="text-[15px] text-ink">Found a new account: <b className="font-medium">{card.name}</b> <span className="tnum">···{card.mask}</span> ({card.issuer})</p>
                    <div className="mt-3 flex flex-wrap gap-2"><ActionButton id="create" label={`Create “${card.name}”`} primary {...btn} /><ActionButton id="pick" label="It’s one I have…" {...btn} /></div>
                  </>)}
                  {ask === 'pick' && (<>
                    <p className="text-[15px] text-ink">Which card is this CSV from?</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {[card, { ...card, name: 'Freedom Test', issuer: 'Chase', mask: '4821' }, { ...card, name: 'Test Checking', issuer: 'Chase', mask: '3030' }].map((c, i) => (
                        <button key={c.mask} type="button" onClick={() => onAction(i === 0 ? 'pick' : 'other')}
                          className={`relative flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-[13px] ${i === 0 ? 'border-info/40 bg-info/5' : 'border-rule'}`}>
                          <MerchantAvatar merchant={c.issuer} size={18} clickable={false} />{c.name} <span className="tnum text-muted">···{c.mask}</span>
                          {i === 0 && waitingFor === 'pick' && <motion.span className="pointer-events-none absolute -inset-1 rounded-xl ring-2 ring-info" animate={{ opacity: [0.2, 1, 0.2] }} transition={loop(1.1)} />}
                        </button>
                      ))}
                    </div>
                  </>)}
                </motion.div>
              )}
            </AnimatePresence>

            {results && (
              <>
                <div className="grid grid-cols-2 gap-2 @3xl:grid-cols-4">
                  {[['Previous balance', FIGURES.previous], ['Payments', FIGURES.payments], ['New charges', FIGURES.charges], ['New balance', FIGURES.balance + (mismatch ?? 0)]].map(([label, cents], i) => (
                    <motion.div key={label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: still ? 0 : i * 0.08 }}
                      className={`rounded-xl border px-3 py-2 ${mismatch && label === 'New balance' ? 'border-warn/50 bg-warn/5' : 'border-rule'}`}>
                      <p className="text-[11.5px] text-muted">{label}</p>
                      <p className="text-[15px] text-ink"><CountUp cents={cents} still={still} /></p>
                    </motion.div>
                  ))}
                </div>
                {mismatch && <p className="text-[12.5px] text-warn">The rows add up to <span className="tnum">{formatMoney(mismatch)}</span> less than the printed balance: a row may be missing.</p>}
                <SortBars still={still} />
                <ul className="divide-y divide-rule rounded-xl border border-rule">
                  {[...ROWS].sort((a, b) => (a.category ? 0 : 1) - (b.category ? 0 : 1)).map((r, i) => (
                    <motion.li key={r.merchant} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: still ? 0 : 0.25 + i * 0.05 }}
                      className="flex items-center gap-3 px-3 py-2 text-[13px]">
                      <span className="tnum w-12 shrink-0 font-mono text-[12px] text-muted">{r.date}</span>
                      <MerchantAvatar merchant={r.merchant} size={20} clickable={false} />
                      <span className="min-w-0 flex-1 truncate text-ink">{r.merchant}</span>
                      <span className="hidden items-center gap-1.5 text-[12px] text-muted @2xl:flex">
                        <span className={`size-2 rounded-full ${r.category ? CATEGORIES[r.category] : 'bg-band ring-1 ring-warn'}`} />{r.category ?? <span className="text-warn">Pick a category</span>}
                      </span>
                      <span className={`tnum w-20 shrink-0 text-right font-mono ${r.cents > 0 ? 'text-earn' : 'text-ink'}`}>{formatMoney(r.cents, { showSign: true })}</span>
                      <AnimatePresence>
                        {approved && (
                          <motion.span initial={{ scale: 2.2, opacity: 0, rotate: -20 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ delay: still ? 0 : i * 0.06, ...SPRING }}
                            className="text-info" aria-label="Saved">✓</motion.span>
                        )}
                      </AnimatePresence>
                    </motion.li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>

        <footer className="flex items-center gap-3 border-t border-rule px-5 py-3">
          <p className="min-w-0 flex-1 text-[12.5px] text-muted">
            {approved ? <>Saved <span className="tnum">{ROWS.length}</span> rows</> : results ? <><span className="tnum">{ROWS.length}</span> rows read · <span className="tnum">{ROWS.length - 1}</span> sorted, one for you</> : 'Reading…'}
          </p>
          <ActionButton id="approve" label={approved ? 'Approved' : 'Approve all'} primary={confirmed} {...btn} />
        </footer>
      </motion.div>
    </motion.div>
  );
}

/* ---------------- the month it lands in ---------------- */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function Landing({ landed, still, phone }) {
  const { card, month, found } = landed;
  return (
    <div className={`mt-6 flex ${phone ? 'flex-col items-center' : 'items-center justify-center'} gap-8`}>
      <motion.div initial={{ y: -120, scale: 0.7, rotate: -6, opacity: 0 }} animate={{ y: 0, scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 140, damping: 18 }}
        className="h-[112px] w-[192px] shrink-0 overflow-hidden rounded-xl shadow-md">
        <div className="origin-top-left scale-50"><CardFace account={card} /></div>
      </motion.div>
      <div className="grid grid-cols-4 gap-2">
        {MONTHS.map((m, i) => {
          const target = i === month;
          const before = i < month;
          return (
            <div key={m} className={`relative h-12 w-16 overflow-hidden rounded-lg border text-center ${before ? 'border-info/30 bg-info/10' : target ? 'border-info/50' : 'border-dashed border-rule'}`}>
              {target && !found && (
                <motion.span className="absolute inset-x-0 bottom-0 bg-info/25" initial={{ height: still ? '100%' : '0%' }} animate={{ height: '100%' }} transition={{ delay: still ? 0 : 0.6, duration: still ? 0 : 0.9, ease: [0.2, 0.8, 0.2, 1] }} />
              )}
              {target && (
                <motion.span className="absolute inset-0 rounded-lg ring-2 ring-info" initial={{ opacity: 0 }}
                  animate={still ? { opacity: 1 } : found ? { opacity: [0, 1, 0, 1, 0] } : { opacity: [0, 1, 0], scale: [1, 1.08, 1] }}
                  transition={{ delay: found ? 0.4 : 1.5, duration: found ? 1.2 : 0.8 }} />
              )}
              <span className={`relative block pt-1.5 text-[13px] ${before || target ? 'text-ink' : 'text-faint'}`}>{m}</span>
              <span className="relative block text-[10.5px] text-muted">{before || target ? 'Statement' : ' '}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Toast({ text, still }) {
  return (
    <AnimatePresence>
      {text && (
        <div key={text} className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center px-4">
          <motion.div initial={{ y: 24, opacity: 0, scale: 0.96 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 24, opacity: 0 }} transition={still ? { duration: 0 } : SPRING}
            className="max-w-full truncate rounded-full border border-rule bg-raised px-4 py-2 text-[13px] text-ink shadow-lg">
            {text}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
