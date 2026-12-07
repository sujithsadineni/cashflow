import { useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { maskName } from '../../api';
import { personForHolder } from '../../lib/imports/holder-name';
import { MiniCard } from '../settings/apple/SplitList';
import { PRIMARY, QUIET } from './batch-buttons';
import { AnchoredPopover } from './AnchoredPopover';

/**
 * Find the card asks (D325, the owner's ask): the card read off the statement
 * is only a guess until the owner says so, so the reading boxes pause on
 * that box and this asks, hung from it like the password popup.
 *
 * D498: the ask shows why it guessed (name, last four, card type, each ticked
 * only when it really matches), and "No, something else" turns the same popup
 * into a list of the other cards, so the answer is given here, not later.
 * "+ New card" hands over to the statement's own new-card form (shared cards,
 * a new person and the limit live there). Closing still lets the boxes play
 * on and the statement asks later. Nothing is ever filed without an answer:
 * the wrong card is the worst mistake an import can make.
 */

const X = (
  <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2 2 10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
);
const TICK = (
  <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-label="matches"><path d="m5 10.5 3.2 3.2L15 6.8" /></svg>
);
const same = (a, b) => Boolean(a && b) && a.trim().toLowerCase() === b.trim().toLowerCase();

function Head({ back, title, busy, onClose }) {
  return (
    <div className="mb-2.5 flex items-center gap-2">
      {back && <button type="button" onClick={back} disabled={busy} className="text-[13px] font-semibold text-info hover:brightness-110">‹ Back</button>}
      <p className={`flex-1 text-[15px] font-semibold text-ink ${back ? 'text-center' : ''}`}>{title}</p>
      <button type="button" onClick={onClose} disabled={busy} aria-label="Close"
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-band text-muted transition-colors hover:text-ink">{X}</button>
    </div>
  );
}

function CardLine({ account, size }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <MiniCard account={account} size={size} />
      <div className="min-w-0">
        <p className="truncate text-[14px] font-medium text-ink">
          {account.name}{account.mask && <span className="font-mono text-[13px] font-normal text-muted tnum"> ···{account.mask}</span>}
        </p>
        {account.person_name && <p className="truncate text-[12px] text-muted">{maskName(account.person_name)}</p>}
      </div>
    </div>
  );
}

/**
 * account: the suggested one; accounts: all of them, for picking another; holder and card: what the
 * statement prints ({ name, issuer, mask }). onAttach(account, force) → 'ok', { mismatch } or an error
 * message (a promise); onNewCard(); onDone(account) after the "That's the card" moment; onClose().
 */
export function ConfirmCardPopover({ anchorRef, account, accounts, holder, card, onAttach, onNewCard, onDone, onClose }) {
  const still = useReducedMotion();
  const [view, setView] = useState('ask'); // ask | pick
  const [state, setState] = useState('idle'); // idle | busy | ok
  const [error, setError] = useState(null);
  const [mismatch, setMismatch] = useState(null); // the API's "doesn't look like this account"
  const [pickedId, setPickedId] = useState(null);
  const busy = state !== 'idle';

  const chosen = view === 'ask' ? account : accounts.find((a) => a.id === pickedId) ?? null;
  const attach = async (force = false) => {
    setState('busy');
    setError(null);
    const answer = await onAttach(chosen, force);
    if (answer === 'ok') {
      setState('ok');
      setTimeout(() => onDone(chosen), still ? 300 : 800);
      return;
    }
    setState('idle');
    if (answer?.mismatch) setMismatch(answer.mismatch);
    else setError(answer);
  };
  const go = (next) => { setView(next); setError(null); setMismatch(null); };

  const label = chosen && [chosen.name, chosen.mask && `···${chosen.mask}`].filter(Boolean).join(' ');
  const status = (fallback) => (
    <p role="status" className={`mt-2 text-[12px] ${error ? 'text-spend' : state === 'ok' ? 'text-info' : 'text-muted'}`}>
      {error ?? (state === 'ok' ? `On ${label}. Reading on…` : fallback)}
    </p>
  );
  const mismatchLine = mismatch && <p className="mt-2.5 rounded-lg bg-spend/10 px-2.5 py-1.5 text-[12px] text-spend">{mismatch}</p>;
  const primaryLabel = (idle) => (state === 'busy' ? 'Attaching…' : state === 'ok'
    ? <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-label="Attached"><path d="m5 10.5 3.2 3.2L15 6.8" /></svg>
    : mismatch ? 'Use it anyway' : idle);

  if (view === 'ask') {
    // Why it guessed this card: each thing the statement prints beside the card's own, ticked only when they agree.
    const checks = [
      holder && { k: 'Name on statement', v: maskName(holder), ok: Boolean(account.person_name && personForHolder(holder, [{ name: account.person_name }])) },
      card?.mask && { k: 'Ends in', v: card.mask, mono: true, ok: card.mask === account.mask },
      card?.name && { k: 'Card type', v: card.name, ok: same(card.name, account.name) },
    ].filter(Boolean);
    return (
      <AnchoredPopover anchorRef={anchorRef} label="Is this the card?" busy={state === 'busy'} onClose={onClose}>
        <Head title={state === 'ok' ? "That's the card" : 'Is this the card?'} busy={state === 'busy'} onClose={onClose} />
        <CardLine account={account} size="xl" />
        {checks.length > 0 && (
          <ul className="mt-2.5 divide-y divide-rule rounded-xl bg-band px-3">
            {checks.map((c) => (
              <li key={c.k} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                <span className="text-muted">{c.k}</span>
                <span className={`flex min-w-0 items-center gap-1.5 ${c.ok ? 'text-ink' : 'text-warn'}`}>
                  <span className={`truncate ${c.mono ? 'font-mono tnum' : ''}`}>{c.v}</span>
                  {c.ok && <span className="text-info">{TICK}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {mismatchLine}
        <div className="mt-2.5 flex items-center justify-end gap-2">
          <button type="button" onClick={() => go('pick')} disabled={busy} className={QUIET}>No, something else</button>
          <button type="button" onClick={() => attach(Boolean(mismatch))} disabled={busy} autoFocus className={PRIMARY}>{primaryLabel("Yes, that's it")}</button>
        </div>
        {status('Nothing is filed until you say which card.')}
      </AnchoredPopover>
    );
  }

  // Which card is it: every other card first, the one turned down last and greyed.
  const others = accounts.filter((a) => a.id !== account.id);
  const endsOff = chosen && card?.mask && chosen.mask && chosen.mask !== card.mask;
  return (
    <AnchoredPopover anchorRef={anchorRef} label="Which card is it?" busy={state === 'busy'} onClose={onClose}>
      <Head back={() => go('ask')} title={state === 'ok' ? "That's the card" : 'Which card is it?'} busy={busy} onClose={onClose} />
      {(holder || card?.mask) && (
        <p className="-mt-1 mb-2 text-[12px] text-muted">
          {holder && `Printed for ${maskName(holder)}`}{holder && card?.mask && ' · '}{card?.mask && <>ends in <span className="font-mono tnum">{card.mask}</span></>}
        </p>
      )}
      <div role="radiogroup" aria-label="Your cards" className="max-h-60 overflow-y-auto rounded-xl bg-band p-1">
        {[...others, account].map((a) => {
          const off = a.id === account.id;
          const on = a.id === pickedId;
          return (
            <button key={a.id} type="button" role="radio" aria-checked={on} disabled={off || busy}
              onClick={() => { setPickedId(a.id); setError(null); setMismatch(null); }}
              className={`flex w-full items-center gap-2.5 rounded-[10px] p-2 text-left transition-colors ${on ? 'bg-info/15 ring-1 ring-info/55' : 'hover:bg-raised/60'} ${off ? 'opacity-45' : ''}`}>
              <span aria-hidden="true" className={`size-[18px] shrink-0 rounded-full border-[1.5px] ${on ? 'border-[5px] border-info' : 'border-rule-str'}`} />
              <div className="min-w-0 flex-1"><CardLine account={off ? { ...a, person_name: null } : a} /></div>
              {off && <span className="shrink-0 text-[11px] text-muted">said no</span>}
            </button>
          );
        })}
      </div>
      {endsOff && !mismatch && <p className="mt-2.5 rounded-lg bg-warn/12 px-2.5 py-1.5 text-[12px] text-warn">Ends in {chosen.mask}, not {card.mask}. Check that's right.</p>}
      {mismatchLine}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <button type="button" onClick={onNewCard} disabled={busy} className={QUIET}>+ New card</button>
        <button type="button" onClick={() => attach(Boolean(mismatch))} disabled={busy || !chosen} className={`${PRIMARY} min-w-0 truncate`}>
          {primaryLabel(chosen ? `Use ${chosen.name}` : 'Pick a card')}
        </button>
      </div>
      {status('Not sure? Close this. The statement asks again.')}
    </AnchoredPopover>
  );
}
