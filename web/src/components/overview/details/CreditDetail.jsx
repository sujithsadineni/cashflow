import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router-dom';
import { api, formatMoney, formatShortDate } from '../../../api';
import { useApi } from '../../../hooks/use-api';
import { useDesign } from '../../../hooks/use-design';
import { DetailDialog } from '../../ui/DetailDialog';
import { CreditIcon } from '../../cards/CardIcons';
import { CardFace } from '../../cards/CardCarousel';
import { YearSwitch } from './MoneyExplorer';
import { creditGroups, creditMonths, householdUtilisation, statementFreshness, utilisationTone } from '../../../lib/cards/utilisation';
import { aprText, longDate } from '../../../lib/loans/balance-transfer';
import { monthLong, todayISO } from '../../../lib/app/dates';
import { Loading } from '../../ui/Loading';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const BAR = { muted: ['bg-ink/80', 'bg-ink/45', 'bg-ink/15'], warn: ['bg-warn', 'bg-warn/55', 'bg-warn/20'], spend: ['bg-spend', 'bg-spend/55', 'bg-spend/20'] };
const FILL = { muted: 'bg-muted', warn: 'bg-warn', spend: 'bg-spend', earn: 'bg-earn' };
const TEXT = { muted: 'text-ink', warn: 'text-warn', spend: 'text-spend', earn: 'text-earn' };

/**
 * Twelve months of the household's share of its limits, as bars scaled to
 * the year's highest month, each labelled with its exact share (D358). The same reading as the money explorer's bars (MoneyExplorer.jsx):
 * months still to come are a stub, the picked one is solid, hover says the
 * month's figures, tap picks it. Coloured by the same thresholds as every
 * credit bar: quiet under 30%, amber from 30%, red from 70%.
 */
function UsedBars({ months, picked, onPick }) {
  const [hovered, setHovered] = useState(null);
  const pickedAt = months.findIndex((m) => m.month === picked);
  const tip = hovered !== null ? months[hovered] : null;
  // Scaled to the year's highest month, like the money bars, so a quiet year still shows its shape.
  const top = Math.max(10, ...months.map((m) => m.household?.pct ?? 0));
  if (months.every((m) => !m.household)) return <p className="py-8 text-center text-sm text-faint">No limits on file for this year.</p>;
  return (
    <div className="relative">
      <div className="flex h-44 items-end gap-1 sm:gap-2" onMouseLeave={() => setHovered(null)}>
        {months.map((m, i) => {
          const h = m.household;
          const bar = BAR[h?.tone ?? 'muted'];
          const on = i === pickedAt || i === hovered;
          return (
            <button key={m.month} type="button" disabled={!h} onClick={() => onPick(m.month)}
              onMouseEnter={() => setHovered(i)} onFocus={() => setHovered(i)} onBlur={() => setHovered(null)}
              aria-pressed={i === pickedAt} aria-label={`${MONTHS[i]}: ${h ? `${h.pct}% used` : 'no figure'}`}
              className="group relative flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-end outline-none disabled:cursor-default">
              {h && (on || pickedAt < 0) && <span className="mb-1 font-mono text-[10px] text-muted tnum sm:text-[11px]">{h.pct}%</span>}
              <span className={`w-full max-w-9 rounded-t-[4px] transition-colors ${!h ? 'h-px bg-rule' : on ? bar[0] : pickedAt < 0 ? bar[1] : bar[2]}`}
                style={h ? { height: `${Math.max((Math.min(h.pct, 100) / top) * 100, 2)}%` } : undefined} />
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-1 sm:gap-2" aria-hidden="true">
        {months.map((m, i) => <span key={m.month} className={`flex-1 text-center text-[10px] sm:text-[11px] ${i === pickedAt ? 'text-ink' : 'text-faint'}`}>{MONTHS[i]}</span>)}
      </div>
      {tip?.household && (
        <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 rounded-lg border border-rule bg-raised px-3 py-1.5 text-xs shadow-sm tnum">
          {monthLong(tip.month)}: <span className="text-ink">{tip.household.pct}%</span> · {formatMoney(tip.household.used)} of {formatMoney(tip.household.limit)}
        </div>
      )}
    </div>
  );
}


/* ------------------------------------------------------------------ shared pieces */

/** A share of a limit as a bar; `mark` draws the 30% line. */
function Meter({ pct, tone, mark = null, tall = false }) {
  return (
    <div className={`relative w-full overflow-hidden rounded-full bg-band ${tall ? 'h-3' : 'h-2'}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <div className={`h-full rounded-full ${FILL[tone]}`} style={{ width: `${Math.min(Math.max(pct, pct > 0 ? 1 : 0), 100)}%` }} />
      {mark != null && <div className="absolute inset-y-0 w-0.5 bg-ink/60" style={{ left: `${mark}%` }} title={`${mark}%`} />}
    </div>
  );
}

/** A card's own art, small (the Cards page's face, by zoom: a transform went blank inside the scroll). */
function Thumb({ account, className = '' }) {
  if (!account) return <div className={`h-[42px] w-[72px] shrink-0 rounded-md bg-band ${className}`} />;
  return (
    <div className={`h-[42px] w-[72px] shrink-0 overflow-hidden rounded-md shadow-sm ${className}`} aria-hidden="true">
      <div className="w-96" style={{ zoom: 0.1875 }}><CardFace account={account} /></div>
    </div>
  );
}

/** Whether the card's latest statement is in (by its closing day, always against today). */
function Status({ latest, closingDay, today, compact = false }) {
  const f = statementFreshness(latest?.period_end, closingDay, today);
  if (f.latest) {
    return (
      <span className="inline-flex items-center gap-1 text-[12px] text-faint">
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        {compact ? 'Up to date' : 'Latest statement in'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-warn/30 bg-warn/10 px-2 py-0.5 text-[11px] font-medium text-warn">
      <span className="size-1.5 rounded-full bg-warn" aria-hidden="true" />
      {f.due ? `${formatShortDate(f.due)} statement not in` : 'No statement yet'}
    </span>
  );
}

/** The latest statement on file, in a line: its period, what it owed, the minimum and when. */
function latestLine(st, asOf) {
  if (!st) return 'No statement on file';
  // The picked month's statement is the latest one: say so; else name the newer one apart.
  // "Latest statement in" beside the name already says when it's the newest (D494): just its period here.
  const parts = [`${st.period_end === asOf ? 'Statement' : 'Latest statement:'} ${formatShortDate(st.period_start)} – ${formatShortDate(st.period_end)}`];
  if (st.closing_balance_cents != null) parts.push(`${formatMoney(Math.max(st.closing_balance_cents, 0))} balance`);
  if (st.minimum_payment_cents && st.payment_due_date) parts.push(`${formatMoney(st.minimum_payment_cents)} min due ${formatShortDate(st.payment_due_date)}`);
  else if (st.payment_due_date) parts.push(`due ${formatShortDate(st.payment_due_date)}`);
  return parts.join(' · ');
}

/** The rate chip: a transfer card's 0% end, else the latest statement's purchase APR. */
const rateOf = (loan, st) => (loan?.deadline_date ? `0% until ${longDate(loan.deadline_date)}` : st?.apr_purchase_bps != null ? `${aprText(st.apr_purchase_bps)} APR` : null);

/* ------------------------------------------------------------------ the groups, said */

/** The three groups with their words, tones and emoji, from creditGroups. */
function groupsOf(groups) {
  const t = groups.transfers, e = groups.everyday, u = groups.unused;
  const first = t.loans[0];
  return [
    { key: 'transfers', title: 'Balance transfers', emoji: '🔁', tone: 'muted', border: 'border-t-ink/70', tint: 'bg-vivid-amber/10', g: t, open: true,
      subtitle: <>Planned 0% debt: {t.loans.length} loan{t.loans.length === 1 ? '' : 's'}{first?.deadline_date ? `, the first 0% ends ${longDate(first.deadline_date)}` : ''} · <Link to="/settings?tab=loans" className="text-info hover:underline">Loans</Link></> },
    { key: 'everyday', title: 'Everyday', emoji: '🛒', tone: utilisationTone(e.pct), border: e.pct >= 30 ? 'border-t-warn' : 'border-t-muted', tint: 'bg-vivid-blue/10', g: e, open: true,
      subtitle: `Day-to-day spending: ${e.pct}% of these cards’ limits` },
    { key: 'unused', title: 'Unused', emoji: '💤', tone: 'earn', border: 'border-t-earn', tint: 'bg-vivid-green/10', g: u, open: false,
      subtitle: `${formatMoney(u.limit)} of limit with nothing owed` },
  ].filter((x) => x.g.rows.length);
}

/* ------------------------------------------------------------------ Classic: the ledger */

function LedgerHero({ household, shown, months, onPick, groups }) {
  const target = Math.round(household.limit * 0.3);
  const t = groups.transfers, e = groups.everyday;
  return (
    <div className="rounded-xl border border-rule bg-raised p-5">
      <div className="flex flex-col justify-between gap-4 border-b border-rule pb-4 md:flex-row md:items-end">
        <div>
          {/* The dialog's header already carries the gauge icon (D494). */}
          <div className="mb-1 text-xs font-medium text-muted">
            Household credit used · {monthLong(shown.month)}
          </div>
          <div className="flex items-baseline gap-3">
            <span className={`font-mono text-[28px] font-semibold tnum ${TEXT[household.tone]}`}>{household.pct}%</span>
            <span className="font-mono text-sm text-muted tnum">{formatMoney(household.used)} of {formatMoney(household.limit)}</span>
          </div>
        </div>
        <div className="md:text-right">
          <div className="mb-1 text-xs text-muted">Available</div>
          <div className="font-mono text-2xl font-semibold tnum text-ink">{formatMoney(household.limit - household.used)}</div>
        </div>
      </div>
      <div className="pt-4">
        <div className="mb-2 flex items-center justify-between text-xs text-muted">
          <span>Every card with a limit · <span className="tnum">{household.cards}</span></span>
          <span className="font-mono tnum text-ink">30% target · {formatMoney(target)}</span>
        </div>
        <Meter pct={household.pct} tone={household.tone} mark={30} tall />
        {t.rows.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
            <span><span className="mr-1.5 inline-block size-2 rounded-sm bg-ink/80 align-middle" />Balance transfers <span className="font-mono tnum text-ink">{formatMoney(t.used)}</span></span>
            <span><span className="mr-1.5 inline-block size-2 rounded-sm bg-ink/35 align-middle" />Everyday <span className="font-mono tnum text-ink">{formatMoney(e.used)}</span></span>
          </div>
        )}
      </div>
      <div className="mt-5 border-t border-rule pt-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-muted">Month by month · pick one</span>
          <span className="rounded-full border border-rule bg-band px-2.5 py-0.5 font-mono text-xs tnum text-ink">{MONTHS[Number(shown.month.slice(5, 7)) - 1]}: {household.pct}% · {formatMoney(household.used)}</span>
        </div>
        <UsedBars months={months} picked={shown.month} onPick={onPick} />
      </div>
    </div>
  );
}

function LedgerRow({ r, i, today }) {
  const { card, u, st, loan } = r;
  const rate = rateOf(loan, st);
  return (
    <div className={`px-5 py-3.5 ${i % 2 ? 'bg-band/30' : ''}`}>
      <div className="mb-1.5 flex flex-col justify-between gap-1.5 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-ink">{card.nickname ?? card.name}</span>
          {card.mask && <span className="font-mono text-xs text-faint">•••• {card.mask}</span>}
          {rate && <span className="rounded border border-rule bg-band px-2 py-0.5 text-[11px] text-muted tnum">{rate}</span>}
          <Status latest={st} closingDay={card.closing_day} today={today} />
        </div>
        <div className="font-mono text-xs text-muted tnum">
          {u.available != null && <>{formatMoney(u.available)} available · </>}as of {formatShortDate(u.asOf)}{u.limitAsOf && <> · limit from {formatShortDate(u.limitAsOf)}</>}
        </div>
      </div>
      <div className="mb-1.5 flex flex-col justify-between gap-0.5 font-mono text-xs tnum md:flex-row">
        <span className="shrink-0 whitespace-nowrap"><span className={`font-semibold ${TEXT[u.tone]}`}>{u.pct}%</span><span className="text-muted"> of {u.manual ? 'your' : 'the'} limit · </span><span className="text-ink">{formatMoney(u.used)}</span><span className="text-muted"> of {formatMoney(u.limit)}</span></span>
        <span className="min-w-0 font-sans text-muted md:text-right">{latestLine(st, u.asOf)}</span>
      </div>
      <Meter pct={u.pct} tone={u.tone} />
    </div>
  );
}

function LedgerGroup({ x, rows, today, open, onToggle }) {
  return (
    <div className={`overflow-hidden rounded-xl border border-t-[3px] border-rule bg-raised ${x.border}`}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full flex-col justify-between gap-3 px-5 py-4 text-left hover:bg-band/50 sm:flex-row sm:items-center">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2.5">
            <span className="text-base font-semibold text-ink">{x.title}</span>
            <span className="rounded-full border border-rule bg-band px-2 py-0.5 font-mono text-xs text-muted tnum">{x.g.rows.length} card{x.g.rows.length === 1 ? '' : 's'} · {x.g.pct}%</span>
          </div>
          <p className="text-xs text-muted">{x.subtitle}</p>
        </div>
        <div className="flex items-center gap-4 self-end sm:self-center">
          <div className="text-right font-mono tnum">
            <div className="text-sm font-semibold text-ink">{formatMoney(x.g.used)}</div>
            <div className="text-xs text-muted">of {formatMoney(x.g.limit)}</div>
          </div>
          <span className={`flex size-7 items-center justify-center rounded-full border border-rule text-muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9" /></svg>
          </span>
        </div>
      </button>
      {open && <div className="divide-y divide-rule border-t border-rule">{rows.map((r, i) => <LedgerRow key={r.card.id} r={r} i={i} today={today} />)}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ Glass: Apple's grouped lists */

function GlassHero({ household, shown, months, onPick, groups }) {
  const t = groups.transfers, e = groups.everyday;
  return (
    <div className="rounded-[18px] bg-[var(--g-solid,var(--color-raised))] p-5 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_18px_40px_-24px_rgb(0_0_0/0.35)]">
      <div className="text-[13px] text-muted">{monthLong(shown.month)}</div>
      <div className="mt-0.5 flex items-end justify-between gap-4">
        <div className={`text-[44px] leading-none font-semibold tracking-tight tnum ${TEXT[household.tone]}`}>{household.pct}%</div>
        <div className="text-right">
          <div className="text-[13px] text-muted">Available</div>
          <div className="text-[22px] font-semibold tnum text-ink">{formatMoney(household.limit - household.used)}</div>
        </div>
      </div>
      <div className="mt-4"><Meter pct={household.pct} tone={household.tone} mark={30} tall /></div>
      <div className="mt-1.5 flex justify-between text-[12px] text-muted tnum"><span>{formatMoney(household.used)} of {formatMoney(household.limit)}</span><span>30% · {formatMoney(Math.round(household.limit * 0.3))}</span></div>
      {t.rows.length > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-band/70 px-3.5 py-2.5"><div className="text-[12px] text-muted">Balance transfers</div><div className="text-[17px] font-semibold tnum text-ink">{formatMoney(t.used)}</div></div>
          <div className="rounded-xl bg-band/70 px-3.5 py-2.5"><div className="text-[12px] text-muted">Everyday</div><div className="text-[17px] font-semibold tnum text-ink">{formatMoney(e.used)}</div></div>
        </div>
      )}
      <div className="mt-5"><UsedBars months={months} picked={shown.month} onPick={onPick} /></div>
    </div>
  );
}

function GlassGroup({ x, rows, today, open, onToggle, accountOf }) {
  return (
    <section>
      <button type="button" onClick={onToggle} aria-expanded={open} className="mx-1 mb-1.5 flex w-[calc(100%-0.5rem)] items-baseline justify-between text-left">
        <span className="text-[13px] text-muted">{x.title} · <span className="tnum">{x.g.rows.length}</span></span>
        <span className="text-[13px] text-info">{open ? 'Hide' : 'Show'}</span>
      </button>
      <div className="overflow-hidden rounded-[18px] bg-[var(--g-solid,var(--color-raised))] shadow-[0_1px_2px_rgb(0_0_0/0.05)]" style={{ '--gs-inset': '100px' }}>
        <div className="gs-row flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-[13px] text-muted">{x.subtitle}</span>
          <span className="shrink-0 text-[15px] font-semibold tnum text-ink">{formatMoney(x.g.used)}</span>
        </div>
        {open && rows.map(({ card, u, st, loan }) => (
          <div key={card.id} className="gs-row flex items-center gap-3.5 px-4 py-3">
            <Thumb account={accountOf(card.id)} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-[15px] text-ink">{card.nickname ?? card.name}</span>
                <span className={`shrink-0 text-[15px] tnum ${TEXT[u.tone]}`}>{u.pct}%</span>
              </div>
              <div className="mt-1"><Meter pct={u.pct} tone={u.tone} /></div>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[12px] text-muted">
                <span className="tnum">{formatMoney(u.used)} of {formatMoney(u.limit)} on {formatShortDate(u.asOf)}{u.limitAsOf ? ` (limit from ${formatShortDate(u.limitAsOf)})` : ''}{rateOf(loan, st) ? ` · ${rateOf(loan, st)}` : ''}</span>
                <Status latest={st} closingDay={card.closing_day} today={today} compact />
              </div>
              <div className="mt-0.5 text-[12px] text-faint tnum">{latestLine(st, u.asOf)}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Vivid: tinted, with emoji */

function VividGroup({ x, rows, today, open, onToggle, accountOf, index }) {
  const still = useReducedMotion();
  return (
    <motion.div className={`overflow-hidden rounded-2xl ${x.tint}`} initial={still ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.08, type: 'spring', stiffness: 260, damping: 24 }}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-raised text-xl shadow-sm" aria-hidden="true">{x.emoji}</span>
          <div>
            <div className="font-semibold text-ink">{x.title} <span className="text-sm font-normal text-muted">· {x.g.rows.length}</span></div>
            <div className="text-xs text-muted">{x.subtitle}</div>
          </div>
        </div>
        <div className="text-right"><div className="font-mono font-semibold tnum text-ink">{formatMoney(x.g.used)}</div><div className="text-xs text-muted tnum">{x.g.pct}% of {formatMoney(x.g.limit)}</div></div>
      </button>
      {open && (
        <div className="space-y-2 px-3 pb-3">
          {rows.map(({ card, u, st, loan }, i) => (
            <motion.div key={card.id} className="flex gap-3 rounded-xl bg-raised p-3 shadow-sm" initial={still ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }} whileHover={still ? undefined : { y: -2 }}>
              <Thumb account={accountOf(card.id)} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-ink">{card.nickname ?? card.name}</span>
                  {rateOf(loan, st) && <span className="rounded-full bg-band px-2 py-0.5 text-[11px] text-muted tnum">{rateOf(loan, st)}</span>}
                  <span className="ml-auto"><Status latest={st} closingDay={card.closing_day} today={today} /></span>
                </div>
                <div className="mt-1.5"><Meter pct={u.pct} tone={u.tone} /></div>
                <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs text-muted tnum">
                  <span><span className={`font-semibold ${TEXT[u.tone]}`}>{u.pct}%</span> · {formatMoney(u.used)} of {formatMoney(u.limit)} on {formatShortDate(u.asOf)}</span>
                  <span>{latestLine(st, u.asOf)}</span>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </motion.div>
  );
}

/* ------------------------------------------------------------------ the dialog */

/**
 * Behind Overview's Credit used card (D346), as an executive ledger (owner's request, Nov 16, from
 * a mockup's first page): the household's share with the 30% target, its parts and the year's
 * months in one card; then the cards in groups (balance transfers, everyday, unused) that fold,
 * each card with its ending, rate, whether its latest statement is in, the picked month's figures
 * and its latest statement's. Classic is the ledger; Glass the same in Apple's grouped lists, each
 * card's art beside it; Vivid in tinted tiles with emoji and gentle motion.
 */
export function CreditDetail({ month, onClose }) {
  const { design } = useDesign();
  const [year, setYear] = useState(Number(month.slice(0, 4)));
  const [picked, setPicked] = useState(month);
  const [folded, setFolded] = useState({});
  const { data } = useApi(`credit:${year}`, () => api.credit(year), { tags: ['imports', 'accounts'] });
  const { data: loans } = useApi('loans:all', () => api.loans.list(true), { tags: ['loans'] });
  const { data: accounts } = useApi('accounts:all', () => api.accounts.list(true), { tags: ['accounts'] });
  const months = creditMonths(data);
  const years = data?.years?.length ? data.years : [year];
  const shown = months.find((m) => m.month === picked && m.household) ?? [...months].reverse().find((m) => m.household) ?? null;
  const household = shown?.household ?? null;
  const groups = shown ? creditGroups(shown.cards, loans ?? [], shown.month) : null;
  const today = todayISO();
  const accountOf = (id) => accounts?.find((x) => x.id === id) ?? null;
  const rowsOf = (g) => g.rows.map(([card, u]) => ({ card, u, st: data?.latest?.[card.id] ?? null, loan: groups.transfers.loans.find((l) => l.linked_account_id === card.id) ?? null }));
  const pickYear = (y) => { setYear(y); setPicked(`${y}-12`); };

  let body = <Loading />;
  if (data && !household) body = <p className="py-8 text-center text-sm text-faint">No limits on file for this year.</p>;
  if (data && household) {
    const list = groupsOf(groups);
    const isOpen = (x) => folded[x.key] ?? x.open;
    const toggle = (x) => setFolded((f) => ({ ...f, [x.key]: !isOpen(x) }));
    const Hero = design === 'glass' ? GlassHero : LedgerHero;
    body = (
      <div className={design === 'glass' ? 'space-y-6' : 'space-y-4'}>
        <Hero household={household} shown={shown} months={months} onPick={setPicked} groups={groups} />
        {list.map((x, i) => {
          const props = { x, rows: rowsOf(x.g), today, open: isOpen(x), onToggle: () => toggle(x), accountOf, index: i };
          return design === 'glass' ? <GlassGroup key={x.key} {...props} /> : design === 'vivid' ? <VividGroup key={x.key} {...props} /> : <LedgerGroup key={x.key} {...props} />;
        })}
      </div>
    );
  }

  return (
    <DetailDialog
      title="Credit used"
      emoji="💳"
      icon={<CreditIcon />}
      tint="bg-vivid-amber/10"
      actions={years.length > 1 && <YearSwitch years={years} year={year} onChange={pickYear} />}
      sections={[{ key: 'ledger', label: null, content: body }]}
      note={[
        'Each card’s balance and limit as its newest statement up to the picked month printed them; a limit you set in Settings → Accounts where none is printed. “Latest statement in” is today’s, by each card’s closing day.',
        household && householdUtilisation(shown.cards)?.without.length ? `Not counted that month: ${householdUtilisation(shown.cards).without.join(', ')} (no limit known).` : null,
      ].filter(Boolean).join(' ')}
      width="max-w-4xl"
      onClose={onClose}
    />
  );
}
