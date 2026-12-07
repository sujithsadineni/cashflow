import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeAction, describeDetail, fieldLabel, formatValue, subjectOf, collapseRuns, readable } from './activity-format.js';

// Real detail shapes, copied from this household's audit_log.
const lookup = {
  categories: [{ id: 7, name: 'Shopping' }, { id: 16, name: 'Costco' }],
  accounts: [{ id: 7, name: 'Chase Total Checking' }],
  people: [{ id: 1, name: 'Alex Morgan' }],
};

test('describeAction: a known action gets its label and emoji; an unknown one is still readable', () => {
  assert.deepEqual(describeAction('transaction.edited'), { emoji: '✏️', label: 'Transaction edited' });
  assert.deepEqual(describeAction('widget.got_polished'), { emoji: '•', label: 'Widget got polished' });
});

test('fieldLabel strips id/cents/bytes and humanizes', () => {
  assert.equal(fieldLabel('category_id'), 'Category');
  assert.equal(fieldLabel('current_balance_cents'), 'Current balance');
  assert.equal(fieldLabel('match_name_contains'), 'Match name contains');
});

test('formatValue: ids become names, cents become money, bytes become KB, empty becomes a dash', () => {
  assert.equal(formatValue('category_id', 16, lookup), 'Costco');
  assert.equal(formatValue('category_id', 999, lookup), '#999');
  assert.equal(formatValue('amount_cents', -12500, lookup), '−$125.00');
  assert.equal(formatValue('size_bytes', 80299), '78 KB');
  assert.equal(formatValue('nickname', null), '—');
  assert.equal(formatValue('all', false), 'No');
});

test('describeDetail: a D142 edit shows from → to with names resolved', () => {
  const d = describeDetail({ changed: ['category_id'], changes: { category_id: { from: 16, to: 7 } } }, lookup);
  assert.deepEqual(d.changes, [{ label: 'Category', from: 'Costco', to: 'Shopping' }]);
  assert.equal(d.legacyFields, null);
  assert.deepEqual(d.facts, []);
});

test('describeDetail: a pre-D142 edit admits it only knows which fields changed', () => {
  const d = describeDetail({ changed: ['category_id', 'merchant'] }, lookup);
  assert.deepEqual(d.changes, []);
  assert.deepEqual(d.legacyFields, ['Category', 'Merchant']);
});

test('describeDetail: a merchant cleanup (from/to at the top level) reads as a name change', () => {
  const d = describeDetail({ to: 'Barclaycard', from: null }, lookup);
  assert.deepEqual(d.changes, [{ label: 'Name', from: '—', to: 'Barclaycard' }]);
});

test('describeDetail: other facts become labeled values; nested objects are kept for their own list', () => {
  const d = describeDetail(
    { rows_parsed: 12, detected_account: null, extraction_report: { pages_total: 2 }, suggested_account_id: 7 },
    lookup
  );
  assert.deepEqual(d.facts, [
    { label: 'Rows parsed', value: '12' },
    { label: 'Detected account', value: '—' },
    { label: 'Extraction report', nested: { pages_total: 2 } },
    { label: 'Suggested account', value: 'Chase Total Checking' },
  ]);
});

test('subjectOf: the name the entry recorded, and the entity it touched', () => {
  assert.deepEqual(subjectOf({ entity_type: 'import_batch', entity_id: 5, detail: { original_filename: 'x.pdf' } }), {
    name: 'x.pdf',
    entity: 'Import batch #5',
  });
  assert.deepEqual(subjectOf({ entity_type: null, detail: {} }), { name: null, entity: null });
  // No name in the detail: the API's joined `subject` fills in; an entity with no id prints no "#null".
  assert.deepEqual(subjectOf({ entity_type: 'transaction', entity_id: 1610, subject: 'Costco', detail: { changed: ['category_id'] } }), {
    name: 'Costco',
    entity: 'Transaction #1610',
  });
  assert.equal(subjectOf({ entity_type: 'app_setting', entity_id: null, detail: {} }).entity, 'App setting');
});

test('entries whose detail holds records never break the page (D199, D200)', () => {
  // payment_match.run: "changed" is a list of rows, not field names.
  const run = describeDetail({ payments: 90, verified: 76, changed: [{ card: 1, to: { via: 'bank' } }] }, lookup);
  assert.equal(run.legacyFields, null);
  assert.deepEqual(run.facts.find((f) => f.label === 'Changed'), { label: 'Changed', value: '1 item' });
  // payment_match.set: from/to are records.
  const set = describeDetail({ from: { via: 'bank', status: 'unverified' }, to: { via: 'cash', location: 'Riverton, NC' } }, lookup);
  assert.deepEqual(set.changes, []);
  assert.deepEqual(set.facts.map((f) => f.label), ['From', 'To']);
  assert.equal(subjectOf({ detail: { to: { via: 'cash' } } }).name, null);
  assert.equal(describeAction('payment_match.run').label, 'Card payments matched to their source');
});

test('subjectOf: a Review fix names what it set in words, not the stored value (D253)', () => {
  const fix = (field, to) => ({ action: 'transaction_review.approved', entity_type: 'transaction', entity_id: 7, detail: { field, from: null, to, check: 'x' } });
  assert.equal(subjectOf(fix('txn_type', 'purchase')).name, 'Type → Purchase');
  assert.equal(subjectOf(fix('category', 'Shopping')).name, 'Category → Shopping');
  assert.equal(subjectOf(fix('amount', '-2000000')).name, 'Amount → −$20,000.00');
  assert.equal(subjectOf({ action: 'transaction_review.undone', detail: { field: 'txn_type', to: null } }).name, 'Type → None');
  assert.equal(subjectOf(fix('txn_type', 'purchase')).entity, 'Transaction #7');
});

test('a Review fix in a row\'s history is labelled by the field it set, a rename as Name', () => {
  assert.equal(describeDetail({ from: null, to: 'Savings', field: 'category', check: 'category_missing' }).changes[0].label, 'Category');
  assert.equal(describeDetail({ from: 'deposit', to: 'refund', field: 'txn_type' }).changes[0].label, 'Type');
  assert.equal(describeDetail({ from: 'Bank of America-Balance Transfer', to: 'Bank of America' }).changes[0].label, 'Name');
});

test('a run of the same change is one row with a count (D313)', () => {
  const e = (id, at, action = 'transaction.edited', merchant = '7-Eleven') => ({ id, action, created_at: `2026-10-18T16:${at}:00Z`, detail: { merchant } });
  const rows = collapseRuns([e(5, '26'), e(4, '26'), e(3, '25'), e(2, '10'), e(1, '10', 'loan.updated', 'BofA')]);
  assert.deepEqual(rows.map((r) => [r.id, r.count]), [[5, 3], [2, 1], [1, 1]]);
  assert.deepEqual(rows[0].members.map((m) => m.id), [5, 4, 3]);
});

test('a Location change reads in words, old and new entries alike (D474)', () => {
  const now = describeDetail({ changes: { location: { from: 'As the statement says', to: '1 Made Up Rd, Mapleton, GA' } } });
  assert.deepEqual(now.changes, [{ label: 'Location', from: 'As the statement says', to: '1 Made Up Rd, Mapleton, GA' }]);
  const old = describeDetail({ before: { how: 'town', city: 'Mapleton', state: 'GA' }, after: { how: 'none' } });
  assert.deepEqual(old.changes, [{ label: 'Location', from: 'Mapleton, GA', to: 'Online' }]);
  assert.equal(describeAction('transaction.place_cleared').label, 'Location back to the statement');
});

test('readable: internal keys and stored filenames as words (D490)', () => {
  assert.equal(readable('costco|monthly|-1055'), 'Costco · monthly · $10.55');
  assert.equal(readable('d364 power|monthly|variable'), 'D364 power · monthly · amount varies');
  assert.equal(readable('1795117470118_zolve_credit_statement_35ec3565-1eba-456a-8f3b-dd47e24a1b2c.pdf'), 'zolve_credit_statement.pdf');
  assert.equal(readable('Costco'), 'Costco');
  assert.equal(readable(null), null);
});
