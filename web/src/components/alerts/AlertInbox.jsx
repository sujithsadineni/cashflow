import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, LayoutGroup, animate, motion } from 'motion/react';
import { formatMoney } from '../../api';
import { MerchantAvatar } from '../ui/MerchantAvatar';
import { MiniCard } from '../settings/apple/SplitList';
import { accountArt } from '../../lib/cards/account-art';
import { DUE_SOON_DAYS } from '../../lib/alerts/alert-feed';
import { useWide } from '../../hooks/use-wide';

/**
 * Alerts as an inbox (D443, the owner's pick of four): a dense list in five
 * groups beside one alert in full. On a phone the alert opens under its row.
 * ↑ ↓ move through the list. Motion (Glass and Vivid; `still` in Classic and
 * under Reduce Motion): rows stagger in and slide out when answered, the
 * selection glides between rows, the detail slides in, the ring draws, the
 * amount counts up and the meters fill.
 */

const SPRING = { type: 'spring', bounce: 0, duration: 0.4 };
const TONE = {
  pay: { ink: 'text-spend', bg: 'bg-spend', label: 'Pay' },
  upload: { ink: 'text-info', bg: 'bg-info', label: 'Upload' },
  bills: { ink: 'text-warn', bg: 'bg-warn', label: 'Bills' },
  review: { ink: 'text-ink', bg: 'bg-muted', label: 'Review' },
  look: { ink: 'text-muted', bg: 'bg-faint', label: 'Worth a look' },
};
const tone = (i) => TONE[i.tile ?? 'look'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (iso) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}` : '');
const longDay = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const when = (d) => (d == null ? '' : d < 0 ? `${-d}d late` : d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d}d`);
const LOOK = new Set(['usage', 'spend', 'health']);
// The row's two lines: a card's health names the card, its numbers go underneath.
const short = (i) => (LOOK.has(i.kind) ? i.title.replace(/:.*$/, '') : i.kind === 'upcoming' ? i.title.replace(/ statement$/, '') : i.title.replace(/^Pay /, ''));
const line = (i) => (LOOK.has(i.kind) ? i.title.replace(/^[^:]*:\s*/, '') : i.subtitle.split(' · ')[0]);
// The dot says how pressing it is, not which tile: red late or urgent, amber within days, else its tile's colour.
const dot = (i) => (i.kind === 'upcoming' ? 'bg-info/50' : i.urgent || (i.days != null && i.days < 0) ? 'bg-spend' : i.days != null && i.days <= DUE_SOON_DAYS ? 'bg-warn' : i.tile === 'pay' || i.tile === 'upload' ? 'bg-info' : tone(i).bg);
const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/* ------------------------------- small parts ------------------------------- */

function Glyph({ item, size = 'sm' }) {
  const box = size === 'lg' ? 'size-14 rounded-2xl text-[22px]' : 'h-6 w-9 rounded-[5px] text-[11px]';
  if (item.merchant) return <span className={`flex shrink-0 items-center justify-center ${size === 'lg' ? 'w-[84px]' : 'w-9'}`}><MerchantAvatar merchant={item.merchant} size={size === 'lg' ? 48 : 24} clickable={false} /></span>;
  const mark = item.kind === 'terms' ? '%' : item.kind === 'payments' || item.kind === 'review' ? '✓' : item.kind === 'statement' ? '↑' : '•';
  return <span className={`flex shrink-0 items-center justify-center font-semibold text-white ${tone(item).bg} ${box}`} aria-hidden="true">{mark}</span>;
}

function Art({ item, account, size }) {
  if (!account) return <Glyph item={item} size={size} />;
  if (size !== 'lg') return <MiniCard account={account} />;
  const art = accountArt(account);
  return (
    <span className="relative flex h-[54px] w-[84px] shrink-0 items-end justify-end overflow-hidden rounded-[9px] p-1.5 shadow-[0_0_0_0.5px_rgb(0_0_0/0.12),0_6px_16px_-6px_rgb(0_0_0/0.45)]" style={art.style} aria-hidden="true">
      {art.logo && <img src={art.logo} alt="" className="h-4 w-auto rounded-[3px] bg-white/90 px-0.5" />}
    </span>
  );
}

/** Days left as a ring that draws itself in. */
function Ring({ days, urgent, still, calm = false, size = 56 }) {
  if (days == null) return null;
  const late = days < 0;
  const share = late ? 1 : Math.max(0.08, 1 - Math.min(days, 30) / 30);
  const r = size / 2 - 5; const c = 2 * Math.PI * r;
  // `calm`: a countdown to something good (a statement becoming ready), never amber.
  const ink = late || urgent ? 'text-spend' : days <= DUE_SOON_DAYS && !calm ? 'text-warn' : 'text-info';
  return (
    <span className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }} aria-label={late ? `${-days} days late` : `${days} days left`}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth="4.5" className="text-band" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeDasharray={c}
          initial={still ? false : { strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - share) }}
          transition={{ type: 'spring', bounce: 0, duration: 0.9, delay: 0.1 }} className={ink} />
      </svg>
      <span className={`absolute text-[13px] font-semibold tnum ${ink}`}>{late ? `${-days}d` : days === 0 ? 'now' : `${days}d`}</span>
    </span>
  );
}

/** The amount counting up to itself once, when an alert opens. */
function Amount({ cents, still }) {
  const ref = useRef(null);
  useEffect(() => {
    if (still || !ref.current) return undefined;
    const node = ref.current;
    const controls = animate(0, cents, { duration: 0.6, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => { node.textContent = formatMoney(Math.round(v)); } });
    return () => controls.stop();
  }, [cents, still]);
  return <span ref={ref} className="tnum">{formatMoney(cents)}</span>;
}

/** A bar that fills to `pct`, red from 90%, amber from 50%. */
function Meter({ pct, still, toneOf = (p) => (p >= 90 ? 'bg-spend' : p >= 50 ? 'bg-warn' : 'bg-earn') }) {
  return (
    <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-raised">
      <motion.span className={`block h-full rounded-full ${toneOf(pct)}`} initial={still ? false : { width: 0 }} animate={{ width: `${Math.min(100, pct)}%` }} transition={{ type: 'spring', bounce: 0, duration: 0.8, delay: 0.15 }} />
    </span>
  );
}

function Fact({ label, children, block = false }) {
  return (
    <div className={`border-t border-rule px-4 py-2.5 first:border-t-0 ${block ? '' : 'flex items-center justify-between gap-4'}`}>
      <span className={`text-[13px] text-muted ${block ? 'flex justify-between' : ''}`}>{label}</span>
      {children}
    </div>
  );
}

/* --------------------------------- detail --------------------------------- */

function Detail({ item, account, related, onSelect, onAnswer, onDropFile, busy, still }) {
  const [over, setOver] = useState(false);
  const fileRef = useRef(null);
  const f = item.facts ?? {};
  const drop = item.tile === 'upload' && onDropFile;
  const ghost = 'rounded-lg bg-band px-3.5 py-1.5 text-[13px] font-semibold text-ink transition-colors hover:bg-rule disabled:opacity-40';
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <Art item={item} account={account} size="lg" />
        <div className="min-w-0 flex-1">
          <div className={`text-[13px] font-semibold ${tone(item).ink}`}>{tone(item).label}{item.urgent ? ' · urgent' : ''}</div>
          <h3 data-alert-title className="text-[20px] leading-snug font-semibold tracking-[-0.01em] text-ink">{item.title}</h3>
        </div>
        <Ring days={item.days} urgent={item.urgent} still={still} calm={item.kind === 'upcoming'} />
      </div>

      {item.cents != null && (
        <div className="font-mono text-[40px] leading-none font-semibold text-ink tnum"><Amount cents={item.cents} still={still} /></div>
      )}

      <div className="overflow-hidden rounded-2xl bg-band">
        {f.due_date && <Fact label="Due"><span className="text-[14px] text-ink tnum">{longDay(f.due_date)}</span></Fact>}
        {f.minimum_cents != null && f.minimum_cents < item.cents && <Fact label="Minimum"><span className="text-[14px] text-ink tnum">{formatMoney(f.minimum_cents)}</span></Fact>}
        {item.kind === 'statement' && f.closed_on && (
          <>
            <Fact label="Statement"><span className="text-[14px] text-ink tnum">{f.period_start ? `${day(f.period_start)} – ` : ''}{day(f.closed_on)}</span></Fact>
            <Fact label={f.status === 'ready' ? 'Late after' : 'Was due by'}><span className={`text-[14px] tnum ${f.status === 'ready' ? 'text-ink' : 'text-spend'}`}>{longDay(f.expected_by)}</span></Fact>
            {f.likely_quiet && <Fact label="Maybe none"><span className="text-right text-[14px] text-ink">$0 last time and nothing since</span></Fact>}
          </>
        )}
        {item.kind === 'upcoming' && (
          <>
            <Fact label="Closes"><span className="text-[14px] text-ink tnum">{longDay(f.closes_on)}</span></Fact>
            <Fact label="Ready to upload"><span className="text-[14px] text-ink tnum">about {longDay(f.ready_on)} · {when(item.days)}</span></Fact>
            <Fact label="Then"><span className="text-right text-[14px] text-muted">It moves to Act now, and turns late ten days after it closes.</span></Fact>
          </>
        )}
        {f.expected_date && <Fact label="Expected"><span className="text-[14px] text-ink tnum">{longDay(f.expected_date)}</span></Fact>}
        {f.pct != null && (
          <Fact label={<><span>Limit used</span><span className="text-ink tnum">{f.pct}% · {formatMoney(f.used_cents)} of {formatMoney(f.limit_cents)}</span></>} block>
            <Meter pct={f.pct} still={still} />
          </Fact>
        )}
        {f.ratio != null && (
          <Fact label={<><span>Spending this statement</span><span className="text-ink tnum">{formatMoney(f.spend_cents)} · {f.ratio}× usual</span></>} block>
            {/* Usual as a tick on the bar, this statement as the fill. */}
            <span className="relative mt-2 block h-1.5 rounded-full bg-raised">
              <motion.span className="block h-full rounded-full bg-warn" initial={still ? false : { width: 0 }} animate={{ width: '100%' }} transition={{ type: 'spring', bounce: 0, duration: 0.8, delay: 0.2 }} />
              <span className="absolute -top-1 h-3.5 w-0.5 rounded bg-ink" style={{ left: `${Math.max(2, 100 / f.ratio)}%` }} title={`Usually about ${formatMoney(f.usual_cents)}`} />
            </span>
            <span className="mt-1.5 block text-[12px] text-muted">The mark is usual: about {formatMoney(f.usual_cents)}</span>
          </Fact>
        )}
        {!f.due_date && !f.closed_on && !f.closes_on && !f.expected_date && f.pct == null && f.ratio == null && (
          <Fact label="Details"><span className="text-right text-[14px] text-ink">{item.subtitle}</span></Fact>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link to={item.action.to} className="rounded-lg bg-info px-4 py-1.5 text-[13px] font-semibold text-paper transition-[filter] hover:brightness-110">{item.action.label}</Link>
        {/* A statement still to come isn't an alert yet: nothing to snooze or dismiss (D444). */}
        {item.kind !== 'upcoming' && (
          <>
            <button type="button" disabled={busy} className={ghost} onClick={() => onAnswer(item, { kind: 'snooze', days: 1 })}>Snooze a day</button>
            <button type="button" disabled={busy} className={ghost} onClick={() => onAnswer(item, { kind: 'snooze', days: 7 })}>Snooze a week</button>
            {item.tile === 'pay' && <button type="button" disabled={busy} className={ghost} onClick={() => onAnswer(item, { kind: 'paid' })}>Mark paid</button>}
            {item.facts?.likely_quiet && <button type="button" disabled={busy} className={ghost} onClick={() => onAnswer(item, { kind: 'no_statement' })}>No statement this month</button>}
            <button type="button" disabled={busy} className={`${ghost} text-spend`} onClick={() => onAnswer(item, { kind: 'dismiss' })}>{item.tile === 'bills' ? "Dismiss: it's stopped" : 'Dismiss'}</button>
          </>
        )}
      </div>

      {drop && (
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const file = e.dataTransfer.files?.[0]; if (file) onDropFile(item, file); }}
          className={`rounded-2xl border-2 border-dashed px-5 py-6 text-center text-[14px] transition-colors ${over ? 'border-info bg-info/5 text-info' : 'border-rule-str text-muted'}`}
        >
          {busy ? 'Reading…' : over ? 'Drop to upload it' : <>Drop the PDF here, or <button type="button" className="font-semibold text-info" onClick={() => fileRef.current?.click()}>choose it</button></>}
          <input ref={fileRef} type="file" accept="application/pdf,.pdf,.csv" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) onDropFile(item, file); e.target.value = ''; }} />
        </div>
      )}

      {related.length > 0 && (
        <div>
          <h4 className="mb-1.5 px-1 text-[13px] text-muted">Also on this card</h4>
          <div className="overflow-hidden rounded-2xl bg-band">
            {related.map((r) => (
              <button key={r.key} type="button" onClick={() => r.select && onSelect(r.key)} disabled={!r.select}
                className="flex w-full items-center gap-3 border-t border-rule px-4 py-2.5 text-left first:border-t-0 enabled:hover:bg-rule/40">
                <span className={`size-2 shrink-0 rounded-full ${r.dot}`} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{r.title}</span>
                <span className="shrink-0 text-[13px] text-muted tnum">{r.note}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------- page ---------------------------------- */

/**
 * @param groups    inboxGroups(needsYou(…))
 * @param upcoming  upcomingStatements(…), for "Also on this card"
 */
/** The next two weeks, by day (D443): alerts with a date, and statements closing. */
function ComingUp({ entries, onSelect, still }) {
  if (entries.length === 0) return null;
  const days = [...new Set(entries.map((e) => e.date))];
  return (
    <section aria-label="Coming up">
      <h4 className="mb-1.5 px-1 text-[13px] text-muted">Coming up · next two weeks</h4>
      <ol className="overflow-hidden rounded-2xl bg-band">
        {days.map((d, n) => (
          <motion.li key={d} initial={still ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING, delay: still ? 0 : 0.03 * n }}
            className="flex gap-3 border-t border-rule px-4 py-2 first:border-t-0">
            <span className="w-12 shrink-0 pt-0.5 text-[12px] leading-tight font-semibold text-muted tnum">{longDay(d).split(', ')[0]}<br /><span className="text-[15px] text-ink">{Number(d.slice(8, 10))}</span></span>
            <span className="min-w-0 flex-1">
              {entries.filter((e) => e.date === d).map((e) => (
                <button key={e.key} type="button" disabled={!e.select} onClick={() => onSelect(e.key)}
                  className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2.5 rounded-lg px-2 py-1.5 text-left enabled:hover:bg-rule/40">
                  <span className={`size-1.5 shrink-0 rounded-full ${e.dot}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{e.title}</span>
                  <span className="shrink-0 text-[13px] text-muted tnum">{e.note}</span>
                </button>
              ))}
            </span>
          </motion.li>
        ))}
      </ol>
    </section>
  );
}

export function AlertInbox({ groups, upcoming = [], today, byId, selected, onSelect, onAnswer, onDropFile, busyKey, still }) {
  const wide = useWide('(min-width: 1024px)');
  const listRef = useRef(null);
  const flat = groups.flatMap((g) => g.items);
  const item = flat.find((i) => i.key === selected) ?? null;

  // What else this account has going on: its other alerts, and its next statement closing.
  const related = item?.account_id == null ? [] : [
    // Its statement still to come is listed once, as "Next statement" below.
    ...flat.filter((o) => o.key !== item.key && o.account_id === item.account_id && o.kind !== 'upcoming')
      .map((o) => ({ key: o.key, title: LOOK.has(o.kind) ? o.title.replace(/^[^:]*:\s*/, '') : o.title, note: o.days != null ? when(o.days) : '', dot: dot(o), select: true })),
    ...upcoming.filter((u) => u.account_id === item.account_id && u.key !== item.key)
      .map((u) => ({ key: u.key, title: 'Next statement', note: u.subtitle.split(' · ')[0], dot: 'bg-info/50', select: flat.some((o) => o.key === u.key) })),
  ];

  // The next two weeks: every alert with a date ahead (not the open one), and each statement closing.
  const ahead = [
    ...flat.filter((o) => o.key !== selected && o.kind !== 'upcoming' && o.days != null && o.days >= 0 && o.days <= 14 && o.tile && today)
      .map((o) => ({ key: o.key, date: addDays(today, o.days), title: short(o), note: o.cents != null ? formatMoney(o.cents) : '', dot: dot(o), select: true })),
    ...upcoming.filter((u) => u.key !== selected).map((u) => ({ key: u.key, date: u.closes_on, title: `${u.title} statement closes`, note: u.subtitle.split(' · ')[1]?.replace('ready to upload about', 'ready') ?? '', dot: 'bg-info/50', select: flat.some((o) => o.key === u.key) })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 10);

  const move = (e) => {
    const n = flat.findIndex((i) => i.key === selected);
    const to = { ArrowDown: n + 1, ArrowUp: n - 1, Home: 0, End: flat.length - 1 }[e.key];
    if (to == null || !flat[to]) return;
    e.preventDefault();
    onSelect(flat[to].key);
    listRef.current?.querySelector(`[data-key="${CSS.escape(flat[to].key)}"]`)?.focus();
  };

  const detail = item && (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={item.key}
        initial={still ? false : { opacity: 0, x: wide ? 14 : 0, y: wide ? 0 : -6 }} animate={{ opacity: 1, x: 0, y: 0 }} exit={still ? { opacity: 0 } : { opacity: 0, x: wide ? -8 : 0 }}
        transition={{ type: 'spring', bounce: 0, duration: 0.32 }}>
        <Detail item={item} account={byId.get(item.account_id)} related={related} onSelect={onSelect} onAnswer={onAnswer} onDropFile={onDropFile} busy={busyKey === item.key} still={still} />
      </motion.div>
    </AnimatePresence>
  );

  return (
    <div className="overflow-hidden rounded-[22px] border border-rule bg-raised lg:grid lg:h-[min(72vh,760px)] lg:grid-cols-[minmax(320px,400px)_minmax(0,1fr)]">
      <LayoutGroup id="alert-inbox">
        <div ref={listRef} role="listbox" aria-label="Alerts" onKeyDown={move} className="overflow-y-auto overscroll-contain py-1 lg:border-r lg:border-rule">
          {groups.map((g, gi) => (
            <div key={g.key} role="group" aria-label={g.label}>
              <div className="sticky top-0 z-[2] bg-raised/95 px-4 pt-3 pb-1.5 text-[12px] font-semibold text-muted backdrop-blur">{g.label} · <span className="tnum">{g.items.length}</span></div>
              <AnimatePresence initial={false}>
                {g.items.map((i, n) => {
                  const on = i.key === selected;
                  return (
                    <motion.div key={i.key} layout={still ? false : 'position'}
                      initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                      exit={still ? { opacity: 0 } : { opacity: 0, x: -28, height: 0, transition: { duration: 0.22 } }}
                      transition={{ ...SPRING, delay: still ? 0 : Math.min(0.025 * (gi * 3 + n), 0.3) }}>
                      <button type="button" role="option" aria-selected={on} data-key={i.key} tabIndex={on ? 0 : -1}
                        onClick={() => onSelect(i.key)}
                        className={`relative mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-3 rounded-xl px-3 py-2.5 text-left outline-offset-[-2px] ${on ? 'text-paper' : 'text-ink hover:bg-band'}`}>
                        {on && <motion.span layoutId="alert-inbox-selected" transition={still ? { duration: 0 } : { type: 'spring', bounce: 0.15, duration: 0.4 }} className="absolute inset-0 rounded-xl bg-info" aria-hidden="true" />}
                        <span className={`relative size-2 shrink-0 rounded-full ${on ? 'bg-paper' : dot(i)} ${i.urgent && !on ? 'ring-4 ring-spend/15' : ''}`} aria-hidden="true" />
                        <span className="relative"><Art item={i} account={byId.get(i.account_id)} /></span>
                        <span className="relative min-w-0 flex-1">
                          <span className="block truncate text-[14px] leading-snug">{short(i)}</span>
                          <span className={`block truncate text-[12px] ${on ? 'text-paper/80' : 'text-muted'}`}>{line(i)}</span>
                        </span>
                        <span className="relative shrink-0 text-right">
                          {i.cents != null && <span className="block text-[14px] font-semibold tnum">{formatMoney(i.cents)}</span>}
                          <span className={`block text-[12px] tnum ${on ? 'text-paper/80' : i.days != null && i.days < 0 ? 'text-spend' : 'text-muted'}`}>{i.kind === 'upcoming' ? `ready ${when(i.days)}` : when(i.days)}</span>
                        </span>
                      </button>
                      {/* A phone opens the alert under its row. */}
                      {!wide && on && <div className="px-4 pt-2 pb-5">{detail}</div>}
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </LayoutGroup>
      {wide && (
        <div className="flex flex-col gap-7 overflow-y-auto p-7">
          {detail ?? <p className="text-[15px] text-muted">Pick an alert.</p>}
          <ComingUp entries={ahead} onSelect={onSelect} still={still} />
        </div>
      )}
      {/* A phone has no second pane: the next two weeks go under the list. */}
      {!wide && <div className="border-t border-rule p-4"><ComingUp entries={ahead} onSelect={onSelect} still={still} /></div>}
    </div>
  );
}
