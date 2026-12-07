import { formatMoney, TXN_TYPE_LABELS } from '../../api.js';

/**
 * Turns raw audit_log rows into plain language for the Activity page
 * (D142). Pure — no React, no fetches — so activity-format.test.js
 * checks it against real audit detail shapes.
 *
 * `lookup` resolves ids to names using data the app already loaded:
 * { categories, accounts, people } (App.jsx passes them down).
 */

// Every action the app writes today, grouped by what the household
// would call it. Anything new falls back to a readable version of its
// own dotted name, so a future action never shows up blank.
const ACTIONS = {
  'transaction.edited': ['✏️', 'Transaction edited'],
  'transaction.merchant_auto_fixed': ['🪄', 'Merchant name cleaned up'],
  'transaction.approved_despite_duplicate': ['⚠️', 'Approved despite a duplicate'],
  'transaction.duplicate_removed': ['🗑️', 'Duplicate transaction removed'],
  'duplicate.both_real': ['✅', 'Marked both real, not a duplicate'],
  'reward.redeemed': ['🎁', 'Gift card recorded'],
  'assistant.asked': ['✨', 'Question asked'],
  'assistant.claude_failed': ['✨', 'Ask Claude failed'],
  'assistant.answered': ['✨', 'Question answered'],
  'assistant.seen': ['✨', 'Answer read'],
  'assistant.dismissed': ['✨', 'Question dismissed'],
  'reward.redemption_updated': ['🎁', 'Gift card changed'],
  'reward.redemption_voided': ['🗑️', 'Gift card removed'],
  'zelle.reviewed': ['💸', 'Zelle payment reviewed'],
  'import.uploaded': ['📤', 'Statement uploaded'],
  'import.parsed': ['🔍', 'Statement read'],
  'import.parse_failed': ['⛔', 'Statement could not be read'],
  'import.account_confirmed': ['🏦', 'Statement account confirmed'],
  'import.approved': ['✅', 'Transactions approved'],
  'import.deleted': ['🗑️', 'Statement removed'],
  'recurring.created': ['🔁', 'Recurring charge added'],
  'recurring.updated': ['🔁', 'Recurring charge edited'],
  'recurring.linked': ['🔗', 'Payment matched to a recurring charge'],
  'recurring.unlinked': ['✂️', 'Payment unmatched'],
  'recurring.rechecked': ['🔁', 'Recurring charges re-checked'],
  'recurring.deleted': ['🗑️', 'Recurring charges removed'],
  'recurring.candidate_dismissed': ['🙈', 'Suggested recurring charge dismissed'],
  'recurring.suggestion_ignored': ['🙈', 'Suggested recurring charge ignored'],
  'recurring.suggestion_restored': ['🔁', 'Ignored recurring charge suggested again'],
  'merchant_review.approved': ['🏷️', 'Merchant name approved'],
  'merchant_review.dismissed': ['🏷️', 'Merchant suggestion dismissed'],
  'merchant_icon.image_updated': ['🖼️', 'Merchant logo updated'],
  'merchant_icon.image_removed': ['🖼️', 'Merchant logo removed'],
  'merchant_icon.emoji_set': ['😀', 'Merchant emoji set'],
  'account.created': ['💳', 'Account added'],
  'account.updated': ['💳', 'Account edited'],
  'account.dates_changed': ['📅', 'Card days moved'],
  'alert.answered': ['🔕', 'Alert snoozed or dismissed'],
  'alert.unanswered': ['🔔', 'Alert back on'],
  'account.address_read': ['📮', 'Mailing address read'],
  'statement.address_read': ['📮', 'Mailing address read'],
  'statement.member_since_read': ['🗓️', 'Member since read'],
  'transaction.retyped': ['🔁', 'Type corrected'],
  'staged_transaction.retyped': ['🔁', 'Upload rows retyped'],
  'merchant.tidied': ['🧹', 'Merchant names tidied'],
  'merchant.tidy_undone': ['↩️', 'Merchant tidy-up undone'],
  'pdf_password.saved': ['🔑', 'PDF password remembered'],
  'pdf_password.forgotten': ['🔑', 'PDF password forgotten'],
  'pdf_password.relabelled': ['🔑', 'PDF password renamed'],
  'staged_transaction.skipped': ['⏭️', 'Statement line skipped'],
  'staged_transaction.restored': ['↩️', 'Skipped line brought back'],
  'account.image_updated': ['🎨', 'Card image updated'],
  'account.image_removed': ['🎨', 'Card image removed'],
  'category.created': ['🗂️', 'Category added'],
  'category.deleted': ['🗂️', 'Category removed'],
  'category.icon_set': ['🗂️', 'Category icon changed'],
  'loan.created': ['🏦', 'Loan added'],
  'loan.auto_added': ['🏦', 'Balance transfer added to Loans from its statement'],
  'loan.updated': ['🏦', 'Loan edited'],
  'loan.deactivated': ['🏦', 'Loan closed'],
  'contact.updated': ['👤', 'Contact edited'],
  'contact.merged': ['👥', 'Contacts merged'],
  'contact.marked_distinct': ['👥', 'Kept apart: different people'],
  'contact.removed': ['👤', 'Contact removed'],
  'contact.image_updated': ['👤', 'Contact photo updated'],
  'contact.image_removed': ['👤', 'Contact photo removed'],
  'person.renamed': ['👤', 'Person renamed'],
  'person.created': ['👤', 'Person added'],
  'person.avatar_set': ['🧑', 'Avatar changed'],
  'app_setting.changed': ['⚙️', 'Setting changed'],
  'statement.period_backfilled': ['📄', 'Statement dates filled in'],
  'statement.promos_backfilled': ['📄', 'Promo rates read off statements'],
  'transaction.verification_marked': ['🔎', 'Verification deposit marked'],
  'transaction_review.run': ['🔄', 'Transactions re-checked'],
  'transaction_review.queued': ['📝', 'Transactions sent to Review'],
  'transaction_review.approved': ['✅', 'Review fix approved'],
  'transaction_review.dismissed': ['🙈', 'Review finding kept as is'],
  'transaction_review.undone': ['↩️', 'Review fix undone'],
  'payment_match.run': ['🔗', 'Card payments matched to their source'],
  'transfer_match.run': ['🔗', 'Transfers matched between your accounts'],
  'account.dates_learned': ['🗓️', 'Statement days learned from its statements'],
  'transaction.merchant_filled': ['🏷️', 'Card payment given its bank\'s name'],
  'statement.opening_corrected': ['🧾', 'Statement balance corrected'],
  'statement.period_corrected': ['🧾', 'Statement period corrected'],
  'statement.restored': ['🧾', 'Statement summary restored'],
  'statement.card_read': ['🧾', 'Card on statement read'],
  'statement.rewards_read': ['🎁', 'Reward Dollars read off a statement'],
  'statement.dates_read': ['🗓️', 'Due date read off a statement'],
  'statement_gap.answered': ['🗓️', 'Marked: no statement this month'],
  'statement_gap.unanswered': ['↩️', 'No-statement answer undone'],
  'payment_match.set': ['✋', 'Payment source set by hand'],
  'payment_match.cleared': ['↩️', 'Payment source handed back to matching'],
  'loan.suggestion_dismissed': ['🙈', 'Loan suggestion dismissed'],
  'account.balance_recorded': ['💰', 'Balance entered'],
  'account.deactivated': ['💳', 'Account closed'],
  'account.member_added': ['👥', 'Card member added'],
  'account.current_card': ['💳', 'Card updated to its newest statement'],
  'account.nicknames_filled': ['🏷️', 'Nicknames given to accounts'],
  'account.merged': ['🔗', 'Accounts merged into one card'],
  'account.member_changed': ['👥', 'Card member edited'],
  'account.member_undone': ['↩️', 'Card member change undone'],
  'transaction.spenders_read': ['👥', 'Who spent it read from shared card statements'],
  'statement.facts_read': ['📄', 'Credit limits and year-to-date totals read from statements'],
  'statement.promos_relabelled': ['📄', 'Direct-deposit promos read as balance transfers'],
  'person.nickname_set': ['👤', 'Nickname set'],
  'person.car_set': ['🚗', 'Car on the Map set'],
  'transaction.place_set': ['📍', 'Location changed'],
  'transaction.place_cleared': ['📍', 'Location back to the statement'],
  'home.pin_set': ['🏠', 'Home pin moved on the Map'],
  'backup.created': ['💾', 'Backup made'],
  'schema.migrated': ['🗄️', 'Database updated'],
  'import.claude_approved': ['🤖', 'Reading with Claude allowed'],
  'import.rows_recovered': ['🧩', 'Missing rows added'],
  'statement.balances_corrected': ['📄', 'Statement balances corrected'],
};

const words = (s) => s.replace(/_/g, ' ');
const sentence = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Internal keys as words (D490). A recurring suggestion's key (bills.js suggestionKey,
 * "costco|monthly|-1055") reads "Costco · monthly · $10.55"; an upload's stored name drops
 * the timestamp prefix and the UUID the server added ("1795…_statement_35ec…-….pdf" → "statement.pdf").
 */
export function readable(name) {
  if (name == null) return name;
  const s = String(name);
  const key = /^([^|]+)\|([a-z]+)\|(variable|-?\d+)$/.exec(s);
  if (key) return `${sentence(key[1])} · ${key[2]} · ${key[3] === 'variable' ? 'amount varies' : formatMoney(Math.abs(Number(key[3])))}`;
  return s.replace(/^\d{10,}_/, '').replace(/_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\.|$)/i, '');
}

export function describeAction(action) {
  const known = ACTIONS[action];
  if (known) return { emoji: known[0], label: known[1] };
  const [area, verb = ''] = action.split('.');
  return { emoji: '•', label: sentence(`${words(area)} ${words(verb)}`.trim()) };
}

/** "category_id" → "Category", "amount_cents" → "Amount", "size_bytes" → "Size". */
export function fieldLabel(field) {
  return sentence(words(String(field).replace(/_(id|cents|bytes)$/, '')));
}

const nameFrom = (list, id) => list?.find((x) => x.id === id)?.name;

/** One value, as a person would read it. */
export function formatValue(field, value, lookup = {}) {
  if (value === null || value === undefined || value === '') return '—';
  if (field.endsWith('_cents') && typeof value === 'number') return formatMoney(value);
  if (field === 'size_bytes' && typeof value === 'number') {
    return value >= 1_048_576 ? `${(value / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(value / 1024))} KB`;
  }
  if (field === 'category_id') return nameFrom(lookup.categories, value) ?? `#${value}`;
  if (field === 'account_id' || field === 'suggested_account_id') return nameFrom(lookup.accounts, value) ?? `#${value}`;
  if (field === 'person_id') return nameFrom(lookup.people, value) ?? `#${value}`;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    if (value.length === 0) return 'none';
    // A list of records (a run's "changed" rows, D199) is counted, not spelled out.
    if (value.some((v) => v !== null && typeof v === 'object')) return `${value.length} item${value.length === 1 ? '' : 's'}`;
    return value.map((v) => formatValue(field, v, lookup)).join(', ');
  }
  if (typeof value === 'object') return null; // caller renders nested objects as their own list
  return String(value);
}

/**
 * The detail panel's content: `changes` (from → to rows), plus every
 * other fact the entry recorded. `legacyFields` is set for pre-D142
 * edits that only recorded which fields changed, not their values.
 */
const isRecord = (v) => v !== null && typeof v === 'object';

export function describeDetail(detail, lookup = {}) {
  const d = detail ?? {};
  const changes = [];
  let legacyFields = null;

  // A Location answer saved before D474 kept only its records: said in words like the new ones.
  if (!d.changes && isRecord(d.after) && 'how' in d.after) {
    const words = (x) => (!x ? 'As the statement says' : x.how === 'none' ? 'Online' : [x.store_address, x.city && `${x.city}, ${x.state}`].filter(Boolean).join(', '));
    return { changes: [{ label: 'Location', from: words(d.before), to: words(d.after) }], legacyFields: null, facts: [] };
  }
  if (d.changes && typeof d.changes === 'object') {
    for (const [field, { from, to }] of Object.entries(d.changes)) {
      changes.push({ label: fieldLabel(field), from: formatValue(field, from, lookup), to: formatValue(field, to, lookup) });
    }
  } else if ('from' in d && 'to' in d && !isRecord(d.from) && !isRecord(d.to)) {
    // A Review fix records which field it set; a merchant rename has no field (D265: a category fix read "Name").
    const label = d.field ? { txn_type: 'Type', category: 'Category', amount: 'Amount' }[d.field] ?? fieldLabel(d.field) : 'Name';
    changes.push({ label, from: formatValue('from', d.from, lookup), to: formatValue('to', d.to, lookup) });
  } else if (Array.isArray(d.changed) && d.changed.length > 0 && d.changed.every((f) => typeof f === 'string')) {
    // An empty list (a run that changed nothing) isn't a legacy edit: no "Changed:" with nothing under it.
    legacyFields = d.changed.map(fieldLabel);
  }
  // Which keys were already shown above; any other shape (a from/to that are
  // records, a "changed" list of rows) falls through to the facts below.
  const shown = new Set(['changes']);
  if (changes.length > 0 && !d.changes) ['from', 'to'].forEach((k) => shown.add(k));
  if (Array.isArray(d.changed) && d.changed.every((f) => typeof f === 'string')) shown.add('changed');

  const facts = [];
  for (const [field, value] of Object.entries(d)) {
    if (shown.has(field)) continue;
    const text = formatValue(field, value, lookup);
    facts.push(text === null ? { label: fieldLabel(field), nested: value } : { label: fieldLabel(field), value: text });
  }

  return { changes, legacyFields, facts };
}

/** The one-line "what" beside an action: the name of the thing it touched, when the entry recorded one. */
export function subjectOf(entry) {
  const d = entry.detail ?? {};
  // A Review fix names what it set, in words: "Type → Purchase", not "purchase" (D253).
  if (String(entry.action).startsWith('transaction_review.') && d.field) {
    const shown = d.to == null ? 'None'
      : d.field === 'txn_type' ? TXN_TYPE_LABELS[d.to] ?? d.to
      : d.field === 'amount' ? formatMoney(Number(d.to), { showSign: true })
      : d.to;
    const label = { txn_type: 'Type', category: 'Category', amount: 'Amount' }[d.field] ?? fieldLabel(d.field);
    const entity = entry.entity_type ? `${sentence(words(entry.entity_type))}${entry.entity_id != null ? ` #${entry.entity_id}` : ''}` : null;
    return { name: `${label} → ${shown}`, entity };
  }
  // Only text can be a name: some entries store records under these keys (D199).
  const text = (v) => (typeof v === 'string' || typeof v === 'number' ? v : null);
  const name = readable(
    text(d.name) ?? text(d.merchant) ?? text(d.series_name) ?? text(d.zelle_person) ?? text(d.original_filename) ??
    text(d.to) ?? text(d.description) ?? text(d.key) ?? text(entry.subject) ?? null);
  const entity = entry.entity_type
    ? `${sentence(words(entry.entity_type))}${entry.entity_id != null ? ` #${entry.entity_id}` : ''}`
    : null;
  return { name, entity };
}

const RUN_GAP_MS = 2 * 60 * 1000;

/**
 * One row for a run of the same change (D313): back-to-back entries with the
 * same action and the same subject, each within two minutes of the one
 * before, become the newest of them with `count` and `members` (newest
 * first). A bulk fix (51 rows recategorised in a minute) reads as one line
 * instead of filling the log. Anything else passes through with count 1.
 */
export function collapseRuns(entries = []) {
  const out = [];
  for (const e of entries) {
    const prev = out.at(-1);
    const same = prev
      && prev.action === e.action
      && (subjectOf(prev).name ?? null) === (subjectOf(e).name ?? null)
      && Math.abs(new Date(prev.members.at(-1).created_at) - new Date(e.created_at)) <= RUN_GAP_MS;
    if (same) {
      prev.members.push(e);
      prev.count += 1;
    } else {
      out.push({ ...e, count: 1, members: [e] });
    }
  }
  return out;
}
