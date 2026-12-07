import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardUtilisation, householdUtilisation, utilisationTone, statementUtilisation, backLimit, aprText, otherAprs, earnedLine, creditMonths } from './utilisation.js';

// Invented cards with the real shapes.
const card = (id, limit, owed, over = {}) => ({
  id, name: `Card ${id}`, account_type: 'CREDIT_CARD', is_active: true,
  credit_line: limit == null ? null : { credit_limit_cents: String(limit), available_credit_cents: String(limit - Math.max(owed, 0)), closing_balance_cents: String(owed), as_of: '2026-09-24' },
  ...over,
});

test('a card\'s share of its limit, from the same statement', () => {
  assert.deepEqual(cardUtilisation(card(1, 1000000, 250000)), { used: 250000, limit: 1000000, pct: 25, tone: 'muted', asOf: '2026-09-24', available: 750000, availableEstimated: false, manual: false, limitAsOf: null });
});

test('a credit balance owes nothing; no limit printed is no figure, not zero', () => {
  assert.equal(cardUtilisation(card(1, 1000000, -5000)).pct, 0);
  assert.equal(cardUtilisation(card(2, null, 0)), null);
  assert.equal(cardUtilisation(card(3, 0, 0)), null);
});

test('quiet under 30%, amber from 30%, red from 70%', () => {
  assert.deepEqual([29, 30, 69, 70].map(utilisationTone), ['muted', 'warn', 'warn', 'spend']);
});

test('the household sums open cards with a limit and names the ones left out', () => {
  const h = householdUtilisation([card(1, 1000000, 250000), card(2, 500000, 500000), card(3, null, 9000, { name: 'Apple Card' }),
    card(4, 900000, 900000, { is_active: false }), { id: 5, account_type: 'CHECKING', is_active: true }]);
  assert.deepEqual(h, { used: 750000, limit: 1500000, pct: 50, tone: 'warn', cards: 2, without: ['Apple Card'] });
  assert.equal(householdUtilisation([card(3, null, 0)]), null);
});

test('a statement\'s own utilisation, dated by its closing day', () => {
  const u = statementUtilisation({ credit_limit_cents: '800000', available_credit_cents: '780000', closing_balance_cents: '20000', period_end: '2033-03-05' });
  assert.deepEqual([u.pct, u.limit, u.asOf], [3, 800000, '2033-03-05']);
  assert.equal(statementUtilisation({ credit_limit_cents: null, closing_balance_cents: '100' }), null, 'Apple');
  assert.equal(statementUtilisation(null), null);
});

test('the back says where its limit came from, or why there is none', () => {
  const s = { credit_limit_cents: null, available_credit_cents: null, closing_balance_cents: '40000', period_end: '2026-08-17' };
  const last = backLimit({ statement: s, limit_note: 'not_printed', last_limit: { credit_limit_cents: '400000', as_of: '2026-06-14' } });
  assert.deepEqual([last.u.pct, last.u.available, last.u.availableEstimated, last.note, last.lastPrinted], [10, 360000, true, 'of the limit last printed, Jun 2026', true]);
  assert.equal(backLimit({ statement: s, limit_note: 'locked', last_limit: null }).note, 'locked PDF: open it once on Import with its password');
  assert.equal(backLimit({ statement: s, limit_note: 'not_printed', last_limit: null }).note, 'this statement prints no limit');
  assert.equal(backLimit({ statement: { ...s, credit_limit_cents: '100000' } }).u.pct, 40);
  assert.deepEqual(backLimit(null), { u: null, note: null, lastPrinted: false });
});

test('APRs in words, from basis points', () => {
  assert.equal(aprText(2874), '28.74%');
  assert.equal(aprText(0), '0.00%');
  assert.equal(aprText(null), null);
  assert.equal(otherAprs({ apr_balance_transfer_bps: null, apr_cash_advance_bps: 2949, apr_penalty_bps: 2999 }), 'Cash advances 29.49% · Penalty 29.99%');
  assert.equal(otherAprs(null), '');
});

test('what a statement earned, in its own unit', () => {
  const money = (c) => `$${(c / 100).toFixed(2)}`;
  assert.equal(earnedLine({ cashback_earned_cents: '633', rewards: { available_cents: 633 } }, money), 'Earned $6.33 cash back · $6.33 available');
  assert.equal(earnedLine({ cashback_earned_cents: -3, rewards: null, cashback_balance_cents: '196' }, money), 'Gave back $0.03 cash back · $1.96 available');
  assert.equal(earnedLine({ cashback_earned_cents: '181' }, money), 'Earned $1.81 cash back');
  assert.equal(earnedLine({ rewards: { miles: 1966, miles_to: 'Frontier Airlines' } }, money), '1,966 miles sent to Frontier Airlines');
  assert.equal(earnedLine({ cashback_earned_cents: null, cashback_balance_cents: '20896' }, money), '$208.96 in rewards waiting');
  assert.equal(earnedLine({}, money), null);
});

test('a limit the household set is used only where none was printed, and says so (D354)', () => {
  const s = { credit_limit_cents: null, available_credit_cents: null, closing_balance_cents: '50000', period_end: '2026-09-30' };
  const own = backLimit({ statement: s, limit_note: 'not_printed', last_limit: null, manual_limit_cents: '1000000' });
  assert.deepEqual([own.u.pct, own.u.manual, own.note, own.lastPrinted], [5, true, 'of the limit you set', true]);
  assert.equal(backLimit({ statement: s, last_limit: { credit_limit_cents: '400000', as_of: '2026-06-14' }, manual_limit_cents: '1000000' }).note, 'of the limit last printed, Jun 2026', 'printed wins');
  assert.equal(cardUtilisation({ credit_line: { credit_limit_cents: 100, closing_balance_cents: 10, source: 'manual' } }).manual, true);
});

test('against a limit the household set, what\'s available is the rest of it, marked as an estimate (D357)', () => {
  const s = { credit_limit_cents: null, available_credit_cents: null, closing_balance_cents: '12269', period_end: '2026-09-30' };
  const own = backLimit({ statement: s, limit_note: 'not_printed', last_limit: null, manual_limit_cents: '1150000' });
  assert.deepEqual([own.u.available, own.u.availableEstimated], [1137731, true]);
  const credit = backLimit({ statement: { ...s, closing_balance_cents: '-500' }, manual_limit_cents: '1150000' });
  assert.equal(credit.u.available, 1150000, 'a credit balance owes nothing');
  const printed = cardUtilisation({ credit_line: { credit_limit_cents: 100000, available_credit_cents: 90000, closing_balance_cents: 10000 } });
  assert.deepEqual([printed.available, printed.availableEstimated], [90000, false], 'a printed figure is never replaced');
});

test('credit used month by month: the household each month, nothing for months still to come (D358)', () => {
  const line = (limit, owed) => ({ credit_limit_cents: limit, available_credit_cents: null, closing_balance_cents: owed, as_of: '2026-01-05' });
  const data = { through_month: 2, months: [
    { month: '2026-01', cards: [card(1, null, 0, { credit_line: line(1000000, 100000) }), card(2, null, 0, { credit_line: line(1000000, 300000) })] },
    { month: '2026-02', cards: [card(1, null, 0, { credit_line: line(1000000, 500000) })] },
    { month: '2026-03', cards: [card(1, null, 0, { credit_line: line(1000000, 900000) })] },
  ] };
  assert.deepEqual(creditMonths(data).map((m) => m.household?.pct ?? null), [20, 50, null]);
});

test('a month of credit splits into balance-transfer cards, everyday and unused (Nov 16)', async () => {
  const { creditGroups, daysOld } = await import('./utilisation.js');
  const card = (id, used, limit) => ({ id, name: `Card ${id}`, account_type: 'CREDIT_CARD', credit_line: { credit_limit_cents: limit, closing_balance_cents: used, as_of: '2026-11-05' } });
  const cards = [card(1, 1_968_120, 2_400_000), card(2, 44_921, 2_100_000), card(3, 0, 900_000), card(4, 3_994_142, 4_000_000)];
  const loans = [
    { loan_type: 'balance_transfer', linked_account_id: 1, start_date: '2026-09-10', deadline_date: '2027-04-05' },
    { loan_type: 'balance_transfer', linked_account_id: 4, start_date: '2026-12-01', deadline_date: '2027-11-13' }, // not yet
    { loan_type: 'balance_transfer', linked_account_id: 2, start_date: '2024-11-04', deadline_date: '2026-01-13' }, // over
    { loan_type: 'car', linked_account_id: null },
    { loan_type: 'balance_transfer', linked_account_id: 1, start_date: null, deadline_date: '2027-04-05', is_active: false }, // closed, merged
  ];
  const g = creditGroups(cards, loans, '2026-11');
  assert.deepEqual(g.transfers.rows.map(([a]) => a.id), [1]);
  assert.equal(g.transfers.used, 1_968_120);
  assert.deepEqual(g.transfers.loans.map((l) => l.deadline_date), ['2027-04-05']);
  assert.deepEqual(g.everyday.rows.map(([a]) => a.id), [4, 2], 'the highest share first');
  assert.equal(g.everyday.pct, Math.round((100 * (3_994_142 + 44_921)) / (4_000_000 + 2_100_000)));
  assert.deepEqual(g.unused.rows.map(([a]) => a.id), [3]);
  assert.equal(daysOld('2026-10-13', '2026-11-16'), 34);
});

test("a card's statement is the latest once its own closing day's statement is in (Nov 16)", async () => {
  const { statementFreshness: f } = await import('./utilisation.js');
  const today = '2026-11-16';
  assert.deepEqual(f('2026-10-13', 13, today), { latest: false, due: '2026-11-13' }, 'closed Nov 13, not uploaded');
  assert.deepEqual(f('2026-11-13', 13, today), { latest: true, due: null });
  assert.deepEqual(f('2026-10-17', 17, today), { latest: true, due: null }, 'Nov 17 has not closed yet');
  assert.deepEqual(f('2026-11-06', 8, today), { latest: true, due: null }, 'a weekend moved the date');
  assert.deepEqual(f('2026-10-31', 31, today), { latest: true, due: null });
  assert.deepEqual(f('2026-06-14', 17, today), { latest: false, due: '2026-10-17' });
  assert.deepEqual(f('2026-10-25', null, today), { latest: true, due: null }, 'no closing day: one cycle');
  assert.deepEqual(f('2026-09-01', null, today), { latest: false, due: '2026-10-06' });
});

test("a card is a transfer card only once its statement shows the transfer (Nov 16)", async () => {
  const { creditGroups } = await import('./utilisation.js');
  // Closed Oct 13 at $0; the $40,000 arrived Oct 14.
  const cards = [{ id: 2, name: 'BofA Custom', account_type: 'CREDIT_CARD', credit_line: { credit_limit_cents: 4_000_000, closing_balance_cents: 0, as_of: '2026-10-13' } }];
  const loans = [{ loan_type: 'balance_transfer', linked_account_id: 2, start_date: '2026-10-14', deadline_date: '2027-11-13', is_active: true }];
  const october = creditGroups(cards, loans, '2026-10');
  assert.equal(october.transfers.rows.length, 0);
  assert.deepEqual(october.unused.rows.map(([a]) => a.id), [2], 'its Oct 13 statement owed nothing');
  const november = creditGroups([{ ...cards[0], credit_line: { ...cards[0].credit_line, closing_balance_cents: 3_994_142, as_of: '2026-11-13' } }], loans, '2026-11');
  assert.deepEqual(november.transfers.rows.map(([a]) => a.id), [2]);
});
