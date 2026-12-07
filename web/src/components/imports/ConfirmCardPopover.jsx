import { useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { api, dollarsToCents, maskName } from '../../api';
import { Field, Select, TextInput } from '../ui/Form';
import { ACCOUNT_TYPE_CHOICES, blankChoice, personChoices } from '../../lib/categories/dropdown-choices';
import { newAccountDraft, draftBlocked, NEW_PERSON } from '../../lib/imports/new-account-draft';
import { namesOnStatement } from '../../lib/imports/statement-names';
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
 *
 * D508: a card or account the app doesn't have yet is asked about here too.
 * "New account" shows everything a new account needs, filled from the
 * statement (the same draft as the statement's own form), each editable, and
 * creates it here. A statement with several people's names on it (a shared
 * card) is set up on the statement, where who-is-who is asked.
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
/**
 * The new-account form (D508): what was read, editable. Loads the statement (its detected fields and
 * rows) itself, so it fills exactly as the statement's own form would.
 */
function NewAccount({ batchId, people, busy, onSubmit, onShared, footer }) {
  const [batch, setBatch] = useState(null);
  const [shared, setShared] = useState(false);
  const [form, setForm] = useState(null);
  const [limit, setLimit] = useState('');
  const [loadError, setLoadError] = useState(null);
  useEffect(() => {
    let live = true;
    api.imports.staged(batchId).then((d) => {
      if (!live) return;
      setBatch(d.batch);
      setShared(namesOnStatement(d.batch, d.rows).length > 1);
      setForm(newAccountDraft(d.batch, people));
    }).catch((err) => live && setLoadError(err.message));
    return () => { live = false; };
  }, [batchId, people]);

  if (loadError) return <p className="text-[13px] text-spend">{loadError}</p>;
  if (!form) return <p className="py-6 text-center text-[13px] text-muted">Reading what the statement says…</p>;
  if (shared) {
    return (
      <>
        <p className="text-[13px] text-ink">Several people's names are on this statement, so it may be a shared card.</p>
        <p className="mt-1 text-[12px] text-muted">Whether it is, who each name is and their part in it are set up on the statement.</p>
        <div className="mt-3 flex justify-end"><button type="button" onClick={onShared} className={PRIMARY}>Set it up on the statement</button></div>
      </>
    );
  }

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  // Asked only when the statement printed none (D507: optional).
  const limitNeeded = form.account_type === 'CREDIT_CARD' && batch.detected_summary?.credit_limit_cents == null;
  const blocked = draftBlocked(form, { limitText: limit, limitNeeded });
  const preview = { name: form.name || 'New account', mask: form.mask, issuer: form.issuer, account_type: form.account_type || 'CHECKING',
    person_name: form.person_id === NEW_PERSON ? form.new_person : people.find((p) => String(p.id) === form.person_id)?.name };
  const submit = () => onSubmit({ ...form, mask: form.mask.trim() }, limitNeeded && limit.trim() ? dollarsToCents(limit) : undefined);

  return (
    <>
      <CardLine account={preview} size="xl" />
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <Field label="Whose is it?">
          <Select value={form.person_id} onChange={set('person_id')}
            options={[...personChoices(people), { ...blankChoice('Someone new…'), value: NEW_PERSON }]} />
        </Field>
        <Field label="Type">
          <Select value={form.account_type} onChange={set('account_type')}
            options={form.account_type ? ACCOUNT_TYPE_CHOICES : [blankChoice('Pick one…'), ...ACCOUNT_TYPE_CHOICES]} />
        </Field>
        {form.person_id === NEW_PERSON && (
          <Field label="Their name" hint="Added to People" className="col-span-2">
            <TextInput value={form.new_person} onChange={set('new_person')} placeholder="Their name" />
          </Field>
        )}
        <Field label="Name"><TextInput value={form.name} onChange={set('name')} placeholder="What you call it" /></Field>
        <Field label="Bank" hint="Optional"><TextInput value={form.issuer} onChange={set('issuer')} placeholder="The bank" /></Field>
        <Field label="Last 4" hint="Optional">
          <TextInput value={form.mask} onChange={set('mask')} inputMode="numeric" maxLength={4} className="tnum" />
        </Field>
        {limitNeeded && (
          <Field label="Credit limit" hint="Optional">
            <TextInput value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" placeholder="5,000" className="tnum" />
          </Field>
        )}
      </div>
      {footer({ blocked, submit, busy })}
    </>
  );
}

export function ConfirmCardPopover({ anchorRef, account, accounts, people = [], batchId, start = 'ask', holder, card, onAttach, onCreate, onNewCard, onDone, onClose }) {
  const still = useReducedMotion();
  // ask: the suggested card; pick: another of yours; new: one the app doesn't have yet (D508).
  const [view, setView] = useState(account ? 'ask' : start);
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
      {error ?? (state === 'ok' ? (view === 'new' ? 'Added. Reading on…' : `On ${label}. Reading on…`) : fallback)}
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

  if (view === 'new') {
    const create = async (form, limitCents) => {
      setState('busy');
      setError(null);
      const answer = await onCreate(form, limitCents);
      if (answer?.account) {
        setState('ok');
        setTimeout(() => onDone(answer.account), still ? 300 : 800);
        return;
      }
      setState('idle');
      setError(answer);
    };
    return (
      <AnchoredPopover anchorRef={anchorRef} label="New account" busy={state === 'busy'} onClose={onClose} wide>
        <Head back={accounts.length > 0 ? () => go('pick') : null}
          title={state === 'ok' ? 'Account added' : accounts.length ? 'A new account' : 'Your first account'} busy={busy} onClose={onClose} />
        <p className="-mt-1 mb-2.5 text-[12px] text-muted">Read off the statement. Change anything that's wrong.</p>
        <NewAccount batchId={batchId} people={people} busy={busy} onSubmit={create} onShared={onNewCard}
          footer={({ blocked, submit }) => (
            <>
              <div className="mt-3 flex items-center justify-end gap-2">
                <button type="button" onClick={submit} disabled={busy || Boolean(blocked)} className={PRIMARY}>
                  {state === 'busy' ? 'Adding…' : state === 'ok' ? TICK : 'Create & attach'}
                </button>
              </div>
              {status(blocked ?? 'Nothing is saved until you press Create.')}
            </>
          )} />
      </AnchoredPopover>
    );
  }

  // Which card is it: every other card first, the one turned down last and greyed.
  const others = accounts.filter((a) => a.id !== account?.id);
  const endsOff = chosen && card?.mask && chosen.mask && chosen.mask !== card.mask;
  return (
    <AnchoredPopover anchorRef={anchorRef} label="Which account is it?" busy={state === 'busy'} onClose={onClose}>
      <Head back={account ? () => go('ask') : null} title={state === 'ok' ? "That's the card" : 'Which account is it?'} busy={busy} onClose={onClose} />
      {(holder || card?.mask) && (
        <p className="-mt-1 mb-2 text-[12px] text-muted">
          {holder && `Printed for ${maskName(holder)}`}{holder && card?.mask && ' · '}{card?.mask && <>ends in <span className="font-mono tnum">{card.mask}</span></>}
        </p>
      )}
      <div role="radiogroup" aria-label="Your accounts" className="max-h-60 overflow-y-auto rounded-xl bg-band p-1">
        {[...others, account].filter(Boolean).map((a) => {
          const off = a.id === account?.id;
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
        <button type="button" onClick={() => go('new')} disabled={busy} className={QUIET}>+ New account</button>
        <button type="button" onClick={() => attach(Boolean(mismatch))} disabled={busy || !chosen} className={`${PRIMARY} min-w-0 truncate`}>
          {primaryLabel(chosen ? `Use ${chosen.name}` : 'Pick one')}
        </button>
      </div>
      {status('Not sure? Close this. The statement asks again.')}
    </AnchoredPopover>
  );
}
