/**
 * Credit utilisation (D346): what a card owed on its statement against the
 * limit that statement printed, per card and for the household. A
 * comparison of two printed figures, never a projection. Pure; tested in
 * utilisation.test.js.
 */

/**
 * The tone of the bar: quiet under 30% (the share people usually aim to stay
 * under), amber from 30%, red from 70%. Red is for problems in this app.
 */
export const utilisationTone = (pct) => (pct >= 70 ? 'spend' : pct >= 30 ? 'warn' : 'muted');

/** One card: { used, limit, available, pct, tone, asOf }, or null when its statements print no limit. */
export function cardUtilisation(account) {
  const line = account?.credit_line;
  if (!line || line.credit_limit_cents == null || Number(line.credit_limit_cents) <= 0) return null;
  const limit = Number(line.credit_limit_cents);
  // A credit balance owes nothing.
  const used = Math.max(Number(line.closing_balance_cents ?? 0), 0);
  const pct = Math.round((100 * used) / limit);
  const manual = line.source === 'manual';
  const printed = line.available_credit_cents == null ? null : Number(line.available_credit_cents);
  return {
    used, limit, pct, tone: utilisationTone(pct), asOf: line.as_of,
    // Against a limit the household set, what's left of it (D357): an estimate, said as one, since
    // the bank printed no "available" for that limit.
    available: printed ?? (manual ? limit - used : null),
    availableEstimated: printed == null && manual,
    // A limit the household set (D354), not one a statement printed.
    manual,
    // The limit from an older statement, when the newest prints none (Zolve's 2026 layout).
    limitAsOf: line.limit_as_of ?? null,
  };
}

/**
 * The household: every open card with a limit, summed. `cards` counts them,
 * `without` names the open cards whose statements print none (Apple), so the
 * tile can say they're left out rather than quietly leave them out.
 */
export function householdUtilisation(accounts) {
  const open = accounts.filter((a) => a.account_type === 'CREDIT_CARD' && a.is_active !== false);
  const each = open.map((a) => [a, cardUtilisation(a)]);
  const counted = each.filter(([, u]) => u);
  if (counted.length === 0) return null;
  const used = counted.reduce((s, [, u]) => s + u.used, 0);
  const limit = counted.reduce((s, [, u]) => s + u.limit, 0);
  const pct = Math.round((100 * used) / limit);
  return { used, limit, pct, tone: utilisationTone(pct), cards: counted.length, without: each.filter(([, u]) => !u).map(([a]) => a.name) };
}

/** One statement's utilisation (D347): the limit and balance it printed. null when it printed no limit. */
export const statementUtilisation = (s) => (s ? cardUtilisation({ credit_line: {
  credit_limit_cents: s.credit_limit_cents, available_credit_cents: s.available_credit_cents,
  closing_balance_cents: s.closing_balance_cents, as_of: s.period_end,
} }) : null);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthYear = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/**
 * What the back of a card says about its limit (D347), from GET
 * …/statement-facts: the statement's own limit; else the last limit printed
 * before it, dated, when there is one (Zolve's 2026 layout stopped printing
 * it); else why there's none: the statement prints none (Apple), or it's a
 * locked PDF never opened. { u, note, lastPrinted }.
 */
export function backLimit(data) {
  const s = data?.statement;
  if (!s) return { u: null, note: null, lastPrinted: false };
  const own = statementUtilisation(s);
  if (own) return { u: own, note: null, lastPrinted: false };
  if (data.last_limit) {
    const u = cardUtilisation({ credit_line: { credit_limit_cents: data.last_limit.credit_limit_cents, available_credit_cents: null, closing_balance_cents: s.closing_balance_cents, as_of: data.last_limit.as_of } });
    // What's left of that limit, an estimate (D357): this statement printed no "available".
    if (u) Object.assign(u, { available: u.limit - u.used, availableEstimated: true });
    return { u, note: `of the limit last printed, ${monthYear(data.last_limit.as_of)}`, lastPrinted: true };
  }
  // A limit the household set (D354), when no statement has printed one.
  if (data.manual_limit_cents != null) {
    const u = cardUtilisation({ credit_line: { credit_limit_cents: data.manual_limit_cents, available_credit_cents: null, closing_balance_cents: s.closing_balance_cents, as_of: null, source: 'manual' } });
    return { u, note: 'of the limit you set', lastPrinted: true };
  }
  return {
    u: null, lastPrinted: false,
    note: data.limit_note === 'locked' ? 'locked PDF: open it once on Import with its password' : 'this statement prints no limit',
  };
}

/** "28.74%" from basis points; null when not printed. */
export const aprText = (bps) => (bps == null ? null : `${(Number(bps) / 100).toFixed(2)}%`);

/** The statement's other rates in words, for the APR cell's title (D349): "Cash advances 29.49% · Penalty 29.99%". */
export function otherAprs(s) {
  if (!s) return '';
  return [
    ['Balance transfers', s.apr_balance_transfer_bps], ['Cash advances', s.apr_cash_advance_bps], ['Penalty', s.apr_penalty_bps],
  ].filter(([, b]) => b != null).map(([label, b]) => `${label} ${aprText(b)}`).join(' · ');
}

/**
 * What the statement says it earned (D351), one line for the back of the card:
 * miles in miles ("1,966 miles sent to Frontier Airlines"), cash back with
 * what's available ("Earned $6.33 · $6.33 available"; a negative month "Gave
 * back $0.03"), or, where a card prints only a balance (Amex), what's waiting.
 * `money` formats cents. null when the statement printed none of it.
 */
export function earnedLine(s, money) {
  if (!s) return null;
  const r = s.rewards ?? {};
  if (r.miles != null) return `${Number(r.miles).toLocaleString('en-US')} miles sent to ${r.miles_to}`;
  const available = r.available_cents ?? s.cashback_balance_cents;
  if (s.cashback_earned_cents != null) {
    const earned = Number(s.cashback_earned_cents);
    const words = earned < 0 ? `Gave back ${money(-earned)} cash back` : `Earned ${money(earned)} cash back`;
    return available != null ? `${words} · ${money(Number(available))} available` : words;
  }
  return available != null ? `${money(Number(available))} in rewards waiting` : null;
}

/**
 * Credit used month by month (D358), from GET /api/summary/credit: each month
 * the household's share (householdUtilisation over its cards), null for a month
 * still to come or with no limit known yet.
 */
export function creditMonths(data) {
  return (data?.months ?? []).map((m, i) => ({
    month: m.month,
    household: i < (data.through_month ?? 12) ? householdUtilisation(m.cards) : null,
    cards: m.cards,
  }));
}

/**
 * What a month's credit used is made of (owner's request, Nov 16): the cards carrying a 0% balance
 * transfer (a balance-transfer loan on them running that month, D479) apart from everyday cards and
 * unused ones. A transfer is planned debt with its own end date; the household's share alone made it
 * look like spending. Card level: a transfer card's whole statement balance counts as the transfer's.
 * @param cards  the month's cards (GET /summary/credit), each with its credit_line
 * @param loans  every loan (closed too): { loan_type, linked_account_id, start_date, deadline_date, effective_balance_cents }
 * @param month  'YYYY-MM'
 * @returns { transfers, everyday, unused } each { rows: [[card, u]], used, limit, pct }, and transfers.loans
 */
export function creditGroups(cards, loans, month) {
  const first = `${month}-01`, last = `${month}-31`;
  // A closed loan only for the months it ran: one closed with no start (merged into another) never.
  const running = (loans ?? []).filter((l) => l.loan_type === 'balance_transfer' && l.linked_account_id
    && (l.is_active !== false || l.start_date) && (l.start_date ?? first) <= last && (!l.deadline_date || l.deadline_date >= first));
  const rows = cards.map((a) => [a, cardUtilisation(a)]).filter(([, u]) => u).sort((x, y) => y[1].pct - x[1].pct);
  // A card is a transfer card once its statement shows the transfer: a statement that closed the day
  // before it ($0 on Oct 13, the $40,000 arriving Oct 14) is still that card's everyday figure.
  const shows = (l, u) => !l.start_date || !u.asOf || l.start_date <= u.asOf;
  const onCard = new Set(rows.filter(([a, u]) => running.some((l) => l.linked_account_id === a.id && shows(l, u))).map(([a]) => a.id));
  const group = (list) => {
    const used = list.reduce((s, [, u]) => s + u.used, 0), limit = list.reduce((s, [, u]) => s + u.limit, 0);
    return { rows: list, used, limit, pct: limit ? Math.round((100 * used) / limit) : 0 };
  };
  const transfers = group(rows.filter(([a]) => onCard.has(a.id)));
  transfers.loans = running.filter((l) => transfers.rows.some(([a]) => a.id === l.linked_account_id))
    .sort((x, y) => (x.deadline_date ?? '9').localeCompare(y.deadline_date ?? '9'));
  const rest = rows.filter(([a]) => !onCard.has(a.id));
  return { transfers, everyday: group(rest.filter(([, u]) => u.used > 0)), unused: group(rest.filter(([, u]) => u.used === 0)) };
}

const iso = (d) => d.toISOString().slice(0, 10);
const READY_DAYS = 3; // a statement can be downloaded a few days after its closing day

/**
 * Is a card's latest statement in (owner's request, Nov 16)? Not a fixed age: the card's own closing
 * day says when its last statement closed; a few days on it can be downloaded, and from then the
 * statement on file should be that one (a day or two either side: banks move the date for weekends).
 * A card with no closing day learned yet: one cycle (35 days) and a little.
 * @returns { latest, due } due: the closing date of the statement still to upload, or null
 */
export function statementFreshness(asOf, closingDay, today) {
  if (!asOf) return { latest: false, due: null };
  const t = new Date(`${today}T00:00:00Z`);
  const ready = new Date(t.getTime() - READY_DAYS * 86_400_000);
  if (!closingDay) {
    const due = new Date(Date.parse(`${asOf}T00:00:00Z`) + 35 * 86_400_000);
    return due <= ready ? { latest: false, due: iso(due) } : { latest: true, due: null };
  }
  // The last closing date at least READY_DAYS ago (the 31st is a short month's last day).
  const closeIn = (y, m) => new Date(Date.UTC(y, m, Math.min(closingDay, new Date(Date.UTC(y, m + 1, 0)).getUTCDate())));
  let close = closeIn(ready.getUTCFullYear(), ready.getUTCMonth());
  if (close > ready) close = closeIn(ready.getUTCFullYear(), ready.getUTCMonth() - 1);
  const onFile = Date.parse(`${asOf}T00:00:00Z`);
  return onFile >= close.getTime() - READY_DAYS * 86_400_000 ? { latest: true, due: null } : { latest: false, due: iso(close) };
}

/** Days from a statement's date to `today` (both 'YYYY-MM-DD'): how old the figures are. */
export const daysOld = (asOf, today) => (asOf ? Math.round((Date.parse(today) - Date.parse(asOf)) / 86_400_000) : null);
