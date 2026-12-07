import { useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { api, formatMoney } from '../../api';
import { useApi } from '../../hooks/use-api';
import { CardFace } from '../cards/CardCarousel';
import { LoanProgress } from './LoanProgress';
import { percentClearedFor } from '../../lib/loans/loan-progress';
import { aprText, longDate, statusLine, transferInterestLine, withStatementDates } from '../../lib/loans/balance-transfer';
import { monthShort } from '../../lib/app/dates';
import { Segmented } from '../ui/Form';
import { Loading } from '../ui/Loading';

/**
 * A sample of the Loans drill-down rebuilt (owner's request, Nov 15): as wide as Savings (4xl), each
 * loan a card object, the card it's on for a balance transfer and a card of its own for any other
 * loan; picking one shows everything about it below, in the same dialog. Three ways to lay it out,
 * on /loans-preview, to choose from. Real loans, read-only.
 */

const CARD_W = 384, CARD_H = 224; // CardFace's own size (h-56, max-w-96)

/** A loan with no card of its own (a car, a person): the same card shape, in its lender's terms. */
function LoanFace({ loan }) {
  const car = loan.loan_type === 'car';
  return (
    <div className="relative h-56 w-96 overflow-hidden rounded-2xl text-white shadow-md"
      style={{ background: car ? 'linear-gradient(155deg, #3a3f46 0%, #16181b 100%)' : 'linear-gradient(155deg, #3d3a6b 0%, #1d1b38 100%)' }}>
      <div className="absolute left-6 right-6 top-6 flex items-start justify-between">
        <div className="min-w-0">
          <div className="truncate text-base font-medium">{loan.lender ?? loan.name}</div>
          <div className="text-xs text-white/70">{car ? 'Auto loan' : 'Loan'}</div>
        </div>
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-white/80" aria-hidden="true">
          {car ? <path d="M5 16h14M6.5 16l1.6-5h7.8l1.6 5M7 19v-3m10 3v-3M8 13.5h.01M16 13.5h.01" strokeLinecap="round" strokeLinejoin="round" />
            : <path d="M4 9l8-5 8 5M6 10v7m4-7v7m4-7v7m4-7v7M4 19h16" strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
      </div>
      <div className="absolute bottom-[4.5rem] left-6 font-mono text-2xl tnum">{formatMoney(loan.effective_balance_cents)}</div>
      <div className="absolute inset-x-6 bottom-5 flex items-end justify-between text-xs uppercase tracking-wider text-white/75">
        <span className="truncate font-bold text-white">{loan.name}</span>
        {loan.months_remaining != null && <span className="shrink-0 tnum">{loan.months_remaining} left</span>}
      </div>
    </div>
  );
}

/** The card a loan is shown as: its card's face for a balance transfer, else its own. */
function LoanObject({ loan, accounts }) {
  const account = loan.linked_account_id ? accounts.find((a) => a.id === loan.linked_account_id) : null;
  return account ? <div className="w-96"><CardFace account={account} /></div> : <LoanFace loan={loan} />;
}

/** A card object at a scale, tilted toward the pointer when `tilt` (off under Reduce Motion). */
function Card3D({ loan, accounts, scale = 0.6, picked, onPick, tilt = false, style, className = '' }) {
  const ref = useRef(null);
  const still = useReducedMotion();
  const [r, setR] = useState({ x: 0, y: 0 });
  const move = (e) => {
    if (!tilt || still) return;
    const b = ref.current.getBoundingClientRect();
    setR({ x: ((e.clientY - b.top) / b.height - 0.5) * -14, y: ((e.clientX - b.left) / b.width - 0.5) * 18 });
  };
  return (
    <button ref={ref} type="button" onClick={onPick} onPointerMove={move} onPointerLeave={() => setR({ x: 0, y: 0 })} aria-pressed={picked}
      aria-label={`${loan.name}, ${formatMoney(loan.effective_balance_cents)}`}
      className={`relative shrink-0 rounded-2xl text-left outline-none focus-visible:ring-2 focus-visible:ring-info ${className}`}
      style={{ width: CARD_W * scale, height: CARD_H * scale, perspective: 900, ...style }}>
      <div className="origin-top-left transition-transform duration-200 ease-out"
        style={{ transform: `scale(${scale}) rotateX(${r.x}deg) rotateY(${r.y}deg)`, transformStyle: 'preserve-3d' }}>
        <LoanObject loan={loan} accounts={accounts} />
      </div>
      {picked && <span className="pointer-events-none absolute -inset-1 rounded-[1.15rem] ring-2 ring-info" />}
    </button>
  );
}

/* ------------------------------ the details ------------------------------ */

/** Everything about a loan, as label/value pairs, for each layout to arrange its own way. */
function factsOf(loan) {
  const bt = loan.bt;
  const facts = [{ label: 'Owed now', value: formatMoney(loan.effective_balance_cents), tone: 'spend', sub: loan.balance_as_of ? `${longDate(loan.balance_as_of)} statement` : null }];
  if (bt) {
    if (bt.end_date) facts.push({ label: '0% until', value: longDate(bt.end_date), sub: bt.days_left != null ? `${bt.days_left} days` : null });
    if (bt.needed_monthly_cents) facts.push({ label: 'Needed each month', value: formatMoney(bt.needed_monthly_cents), sub: bt.payment_months_left ? `${bt.payment_months_left} payments` : null });
    if (bt.promos?.[0]?.standard_apr_bps != null) facts.push({ label: 'Then', value: `${aprText(bt.promos[0].standard_apr_bps)} APR` });
    if (bt.transferred_cents) facts.push({ label: 'Transferred', value: formatMoney(bt.transferred_cents), sub: bt.since ? longDate(bt.since) : null });
    facts.push({ label: 'Transfer fee', value: formatMoney(bt.fees_cents), sub: bt.fees_cents && bt.transferred_cents ? `${Math.round((bt.fees_cents * 1000) / bt.transferred_cents) / 10}%` : null });
    facts.push({ label: 'Paid on the card since', value: formatMoney(bt.paid_cents), tone: 'earn' });
    const i = transferInterestLine(bt);
    if (i) facts.push({ label: 'Interest on the transfer', value: i.cents ? formatMoney(i.cents) : 'None', tone: i.tone, sub: i.text.replace(/^None · /, '') });
  } else {
    if (loan.monthly_payment_cents) facts.push({ label: 'Monthly payment', value: formatMoney(loan.monthly_payment_cents), sub: loan.months_remaining != null ? `${loan.months_remaining} payments left` : null });
    if (loan.deadline_date) facts.push({ label: 'Paid off by', value: longDate(loan.deadline_date) });
    if (loan.start_date) facts.push({ label: 'Started', value: longDate(loan.start_date), sub: loan.term_months ? `${loan.term_months}-month term` : null });
  }
  return facts;
}

const TONE = { spend: 'text-spend', earn: 'text-earn', ink: 'text-ink', muted: 'text-muted' };

/** The loan's months, paid or not, from its history (the payments found, D298). */
function MonthStrip({ loan, compact = false }) {
  const req = useApi(`loan-history:${loan.id}`, () => api.loans.history(loan.id), { tags: ['loans'] });
  if (!req.data) return <Loading />;
  const months = req.data.months.slice(-12);
  if (!months.length) return <p className="text-xs text-muted">No payments found yet.</p>;
  const top = Math.max(...months.map((m) => m.paid_cents), 1);
  return (
    <div>
      <div className={`flex items-end gap-1.5 ${compact ? 'h-16' : 'h-24'}`}>
        {months.map((m) => (
          <div key={m.month} className="flex h-full flex-1 flex-col justify-end" title={`${monthShort(m.month)}: ${formatMoney(m.paid_cents)} paid`}>
            <div className={`rounded-t-sm ${m.paid_cents ? 'bg-earn/70' : 'bg-rule'}`} style={{ height: `${Math.max(4, (m.paid_cents / top) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1.5 text-[10px] text-faint">
        {months.map((m) => <div key={m.month} className="flex-1 truncate text-center">{monthShort(m.month).split(' ')[0]}</div>)}
      </div>
      <p className="mt-2 text-xs text-muted">Paid so far <span className="font-mono tnum text-ink">{formatMoney(req.data.total_paid_cents)}</span></p>
    </div>
  );
}

function Header({ loan }) {
  const s = loan.bt ? statusLine(loan.bt) : null;
  const percent = percentClearedFor(loan);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="text-lg font-semibold text-ink">{loan.name}</h4>
        <span className="font-mono text-lg tnum text-spend">{formatMoney(loan.effective_balance_cents)}</span>
      </div>
      <p className="text-sm text-muted">{[loan.lender, loan.linked_account_name && `on ${loan.linked_account_name}`].filter(Boolean).join(' · ')}</p>
      {s && <p className={`mt-1 text-sm ${s.tone === 'spend' ? 'text-spend' : 'text-muted'}`}>{s.text}</p>}
      {percent != null && <div className="mt-3"><LoanProgress type={loan.loan_type} percent={percent} size="sm" /></div>}
    </div>
  );
}

/* ------------------------------ three layouts ------------------------------ */

/** A: the wallet. Cards fanned in a row, the picked one lifted out; details as grouped rows. */
function Wallet({ loans, accounts, picked, setPicked }) {
  const still = useReducedMotion();
  return (
    <>
      <div className="flex justify-center px-4 pt-4 pb-2" style={{ perspective: 1200 }}>
        {loans.map((l, i) => {
          const on = l.id === picked.id, mid = (loans.length - 1) / 2;
          return (
            <Card3D key={l.id} loan={l} accounts={accounts} scale={0.5} picked={on} onPick={() => setPicked(l)}
              className={i ? '-ml-24' : ''}
              style={{ zIndex: on ? 10 : i, transition: still ? 'none' : 'transform 260ms cubic-bezier(.2,.8,.2,1)',
                transform: `translateY(${on ? -18 : 0}px) rotateY(${(i - mid) * -6}deg) rotateZ(${(i - mid) * 2.5}deg)` }} />
          );
        })}
      </div>
      <div className="mt-6 space-y-5">
        <Header loan={picked} />
        <div className="divide-y divide-rule overflow-hidden rounded-2xl bg-band/50">
          {factsOf(picked).map((f) => (
            <div key={f.label} className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-sm">
              <span className="text-muted">{f.label}</span>
              <span className="text-right"><span className={`tnum ${TONE[f.tone ?? 'ink']}`}>{f.value}</span>{f.sub && <span className="text-muted tnum"> · {f.sub}</span>}</span>
            </div>
          ))}
        </div>
        <div><p className="mb-2 text-sm text-muted">Month by month</p><MonthStrip loan={picked} /></div>
      </div>
    </>
  );
}

/** B: cover flow. The picked card big in the middle, its neighbours turned away; details as tiles. */
function CoverFlow({ loans, accounts, picked, setPicked }) {
  const still = useReducedMotion();
  const at = loans.findIndex((l) => l.id === picked.id);
  return (
    <>
      <div className="flex h-60 items-center justify-center overflow-hidden" style={{ perspective: 1100 }}>
        {[-1, 0, 1].map((d) => {
          const l = loans[at + d];
          if (!l) return <div key={d} style={{ width: CARD_W * 0.55 }} className="-mx-8" />; // keeps the picked one centred
          return (
            <Card3D key={l.id} loan={l} accounts={accounts} scale={d ? 0.55 : 0.85} picked={false} onPick={() => setPicked(l)}
              className={d ? '-mx-8' : ''}
              style={{ zIndex: d ? 1 : 2, opacity: d ? 0.85 : 1, transition: still ? 'none' : 'transform 320ms cubic-bezier(.2,.8,.2,1)',
                transform: `rotateY(${d * -40}deg)` }} />
          );
        })}
      </div>
      <div className="mt-2 flex justify-center gap-1.5">
        {loans.map((l) => <button key={l.id} type="button" aria-label={l.name} onClick={() => setPicked(l)} className={`size-2 rounded-full ${l.id === picked.id ? 'bg-ink' : 'bg-rule-str'}`} />)}
      </div>
      <div className="mt-5 space-y-5">
        <Header loan={picked} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {factsOf(picked).map((f) => (
            <div key={f.label} className="rounded-2xl bg-band/60 px-4 py-3">
              <div className="text-xs text-muted">{f.label}</div>
              <div className={`mt-0.5 font-mono tnum ${TONE[f.tone ?? 'ink']}`}>{f.value}</div>
              {f.sub && <div className="text-xs text-faint tnum">{f.sub}</div>}
            </div>
          ))}
        </div>
        <div><p className="mb-2 text-sm text-muted">Month by month</p><MonthStrip loan={picked} /></div>
      </div>
    </>
  );
}

/** C: the shelf. Every card in a grid, each tilting toward the pointer; details in two columns. */
function Shelf({ loans, accounts, picked, setPicked }) {
  return (
    <>
      <div className="grid grid-cols-2 justify-items-center gap-4 sm:grid-cols-3">
        {loans.map((l) => (
          <div key={l.id} className="flex flex-col items-center gap-1.5">
            <Card3D loan={l} accounts={accounts} scale={0.62} picked={l.id === picked.id} onPick={() => setPicked(l)} tilt />
            <div className="flex w-full items-baseline justify-between gap-2 px-1 text-xs">
              <span className="truncate text-muted">{l.name}</span>
              <span className="shrink-0 font-mono tnum text-spend">{formatMoney(l.effective_balance_cents)}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-6 border-t border-rule pt-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Header loan={picked} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {factsOf(picked).map((f) => (
              <div key={f.label} className="contents">
                <dt className="text-muted">{f.label}</dt>
                <dd className="text-right"><span className={`tnum ${TONE[f.tone ?? 'ink']}`}>{f.value}</span>{f.sub && <div className="text-xs text-faint tnum">{f.sub}</div>}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div><p className="mb-2 text-sm text-muted">Month by month</p><MonthStrip loan={picked} /></div>
      </div>
    </>
  );
}

const LAYOUTS = { wallet: Wallet, cover: CoverFlow, shelf: Shelf };

/** The drill-down's body in one of the three layouts. */
export function LoanStudio({ accounts, layout }) {
  const req = useApi('loans:now', () => api.loans.list(false, null), { tags: ['loans'] });
  const loans = req.data ? req.data.map(withStatementDates) : null;
  const [pickedId, setPickedId] = useState(null);
  if (!loans) return <Loading />;
  const picked = loans.find((l) => l.id === pickedId) ?? loans[0];
  if (!picked) return <p className="text-sm text-muted">No loans.</p>;
  const Layout = LAYOUTS[layout];
  return <Layout loans={loans} accounts={accounts} picked={picked} setPicked={(l) => setPickedId(l.id)} />;
}

/** /loans-preview: the three, side by side in time, in the dialog's own width. Development only. */
export default function LoansPreview({ accounts }) {
  const [layout, setLayout] = useState('wallet');
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-ink">Loans, three ways</h2>
          <p className="text-sm text-muted">A sample of the Loans drill-down as wide as Savings. Pick a card to see it below.</p>
        </div>
        <Segmented value={layout} onChange={setLayout} options={[{ value: 'wallet', label: '1 · Wallet' }, { value: 'cover', label: '2 · Cover flow' }, { value: 'shelf', label: '3 · Shelf' }]} />
      </div>
      <div className="rounded-2xl border border-rule bg-raised p-6 shadow-lg">
        <LoanStudio accounts={accounts ?? []} layout={layout} />
      </div>
    </div>
  );
}
