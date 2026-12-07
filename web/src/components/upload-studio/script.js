/**
 * The upload story as data: every scenario is a list of beats, and the screen is whatever the
 * beats so far add up to (apply). That makes the mock scrubbable (jump to any beat, step back)
 * and keeps the timing in one place (PACE). Made-up cards and rows only: nothing here is the
 * household's, and nothing calls the API.
 *
 * One journey for every file (the owner's ask): Drop → Read (the six boxes, each one acting on
 * the sheet) → Open (the sheet grows into the statement's view) → Next step (one question) →
 * Land (the card drops into its month). Free reads, Claude, CSVs, passwords and stops all run
 * the same acts; only what happens inside a box changes.
 */

export const STATIONS = [
  { id: 'upload', label: 'Upload' },
  { id: 'open', label: 'Open' },
  { id: 'find', label: 'Find the card' },
  { id: 'rows', label: 'Read rows' },
  { id: 'sort', label: 'Name & sort' },
  { id: 'totals', label: 'Check totals' },
];

// Milliseconds at 1×. Tuned here only.
// Four takes on the Objects icons (owner's pick, Nov 25): an in-tray, a key, the bank, a barcode,
// a tag, a receipt. Same boxes, colours and timing; the look and the motion differ.
export const LOOKS = [
  { value: 'objects', label: 'Outline', blurb: 'Line-drawn objects on a pale tile (New style today)' },
  { value: 'objects-duo', label: 'Duotone', blurb: 'The same lines over a soft fill of the object' },
  { value: 'objects-tile', label: 'Tile', blurb: 'The tile fills with the state’s colour, the object in white on it' },
  { value: 'objects-lively', label: 'Lively', blurb: 'Bigger moves; the tick draws itself and the box pops as it finishes' },
];

export const PACE = {
  step: 1100, // a box working
  tick: 380, // its tick landing
  ask: 1500, // auto-answer waits this long on a question
  morph: 800, // the sheet growing into the dialog
  results: 1700, // figures counting up, rows cascading
  land: 1900, // the card dropping into its month
  toast: 1600,
};

export const CARDS = {
  freedom: { name: 'Freedom Test', issuer: 'Chase', mask: '4821', account_type: 'CREDIT_CARD', holder_name: 'Test Person' },
  everyday: { name: 'Everyday Test', issuer: 'American Express', mask: '1009', account_type: 'CREDIT_CARD', holder_name: 'Test Person' },
  northwind: { name: 'Northwind Rewards', issuer: 'Northwind Test Bank', mask: '7777', account_type: 'CREDIT_CARD', holder_name: 'Test Person' },
  checking: { name: 'Test Checking', issuer: 'Chase', mask: '3030', account_type: 'CHECKING', holder_name: 'Test Person' },
};

export const CATEGORIES = {
  Food: 'bg-vivid-amber',
  Groceries: 'bg-vivid-green',
  Gas: 'bg-vivid-red',
  Shopping: 'bg-vivid-pink',
  Subscriptions: 'bg-vivid-purple',
  Travel: 'bg-vivid-blue',
  Health: 'bg-vivid-teal',
  Payment: 'bg-faint',
};

// Integer cents, negative is money out (CLAUDE.md): a purchase is negative, the payment positive.
export const ROWS = [
  { date: 'Oct 03', merchant: 'Starbucks', category: 'Food', cents: -575 },
  { date: 'Oct 04', merchant: 'Whole Foods', category: 'Groceries', cents: -8412 },
  { date: 'Oct 06', merchant: 'Shell', category: 'Gas', cents: -3840 },
  { date: 'Oct 09', merchant: 'Payment, thank you', category: 'Payment', cents: 42000 },
  { date: 'Oct 11', merchant: 'Netflix', category: 'Subscriptions', cents: -1549 },
  { date: 'Oct 14', merchant: 'Target', category: 'Shopping', cents: -4230 },
  { date: 'Oct 17', merchant: 'Uber', category: 'Travel', cents: -2310 },
  { date: 'Oct 19', merchant: 'CVS', category: 'Health', cents: -1289 },
  { date: 'Oct 22', merchant: 'Amazon', category: 'Shopping', cents: -6107 },
  { date: 'Oct 24', merchant: 'Trader Joe’s', category: 'Groceries', cents: -4762 },
  { date: 'Oct 26', merchant: 'Chipotle', category: 'Food', cents: -1435 },
  { date: 'Oct 29', merchant: 'SQ *Corner Store', category: null, cents: -920 }, // the one left for the person
];

// Money out on the statement, as a positive figure the way the statement prints it.
const charges = -ROWS.filter((r) => r.cents < 0).reduce((s, r) => s + r.cents, 0);
export const FIGURES = { previous: 42000, payments: 42000, charges, balance: charges, due: 'Nov 25', minimum: 3500 };
const fresh = () => Object.fromEntries(STATIONS.map((s) => [s.id, { status: 'waiting', note: null }]));

export function initial(scenario) {
  return {
    phase: 'drop', // drop → read → dialog → landed
    file: scenario.files[0],
    queue: scenario.files.length > 1 ? scenario.files.map((f) => ({ ...f, status: 'waiting' })) : null,
    stations: fresh(),
    sheet: { kind: scenario.files[0].kind, bank: null, locked: false },
    lane: null, // the one place under the boxes for a question, a meter or a stop
    dialog: null, // { method, card, ask, approved }
    landed: null, // { card, month }
    toast: null,
    summary: null, // several files: what happened to each
  };
}

/** One beat's changes on top of the screen so far. `st` is [station, status, note]. */
export function apply(state, set) {
  const next = { ...state };
  for (const [key, value] of Object.entries(set ?? {})) {
    if (key === 'st') {
      const [id, status, note = null] = value;
      next.stations = { ...next.stations, [id]: { status, note } };
    } else if (key === 'restart') {
      next.stations = fresh();
    } else {
      next[key] = value;
    }
  }
  return next;
}

export const screenAt = (scenario, index) => scenario.beats.slice(0, index + 1).reduce((s, b) => apply(s, b.set), initial(scenario));

/* ---------- beat helpers: the story reads top to bottom ---------- */

const beat = (say, set, ms = PACE.step) => ({ say, set, ms });
const work = (id, say, extra) => beat(say, { st: [id, 'active'], ...extra });
const tick = (id, note, extra, status = 'done') => beat(null, { st: [id, status, note], ...extra }, PACE.tick);
const ask = (say, action, set) => ({ say, set, wait: action, ms: PACE.ask });

const dropped = (file) => [
  beat(`“${file}” drops in: the zone swallows it and it becomes a sheet of paper, the six boxes beside it.`, { phase: 'read', st: ['upload', 'active'], sheet: { kind: 'pdf', bank: null, locked: false } }, 900),
  tick('upload', file),
];

const opened = () => [
  work('open', 'Open: the sheet’s corner folds back as the PDF opens.'),
  tick('open', 'Opened', { sheet: { kind: 'pdf', bank: null, locked: false } }),
];

const found = (card, how = 'A bank it reads') => [
  work('find', 'Find the card: a magnifier sweeps the header; the bank’s mark lifts off the sheet.'),
  tick('find', how, { sheet: { kind: 'pdf', bank: card.issuer, locked: false }, lane: { kind: 'card', card } }),
];

const readRows = (via = 'free') => [
  work('rows', via === 'claude'
    ? 'Read rows, by Claude: only the transaction pages fly off to Claude; a meter counts pages and cents.'
    : 'Read rows: a scan line runs down the sheet and the rows peel off it, counting up.',
  { lane: via === 'claude' ? { kind: 'claude', sent: 2, total: 3, cost: 2 } : { kind: 'rows', of: ROWS.length } }),
  tick('rows', `${ROWS.length} rows`),
];

const sorted = () => [
  work('sort', 'Name & sort: each row flies into its category; the bars grow as they land. One it can’t place stays grey.', { lane: { kind: 'sort' } }),
  tick('sort', `${ROWS.length - 1} of ${ROWS.length} sorted`),
];

const totals = (ok = true) => [
  work('totals', ok ? 'Check totals: the printed balance and the rows’ sum slide toward each other…' : 'Check totals: the printed balance and the rows’ sum slide toward each other…',
    { lane: { kind: 'totals', printed: ok ? charges : charges + 1300, sum: charges } }),
  ok
    ? tick('totals', 'Every total matches', { lane: { kind: 'totals', printed: charges, sum: charges, settled: true } })
    : beat('…and stop $13.00 apart: the box turns amber, not red. It isn’t an error, it’s something to check in Review.', { st: ['totals', 'warn', '$13.00 apart'], lane: { kind: 'totals', printed: charges + 1300, sum: charges, settled: true } }, 1300),
];

const openDialog = (method, card, extra = {}) => [
  beat('The sheet grows into the statement’s own view: its pages on the left, what was read on the right.', { phase: 'dialog', lane: null, dialog: { method, card, ask: null, ...extra } }, PACE.morph),
  beat('The figures count up, then the rows cascade in, already sorted, the grey one at the end.', { dialog: { method, card, ask: null, results: true, ...extra } }, PACE.results),
];

const confirmAndLand = (method, card, question = 'confirm', extra = {}) => [
  ask(question === 'confirm'
    ? `One question, at the top: “This looks like ${card.name} ···${card.mask}. Right?”`
    : question === 'create'
      ? `A card it has never seen: “Found a new account: ${card.name} ···${card.mask}.” Create it, or pick one.`
      : 'A CSV names no card: three cards to pick from, the likeliest first.',
  question === 'confirm' ? 'yes' : question === 'create' ? 'create' : 'pick',
  { dialog: { method, card, ask: question, results: true, ...extra } }),
  ask('Answered: the card badge ticks. Now Approve all, the one thing left.', 'approve', { dialog: { method, card, ask: 'approve', results: true, ...extra } }),
  beat('Approved: the rows stamp in, one after another.', { dialog: { method, card, ask: null, results: true, approved: true, ...extra } }, 1200),
  beat('The view folds away and the card drops into its month: the October tile fills from the bottom and rings once.', { phase: 'landed', dialog: null, landed: { card, month: 9 } }, PACE.land),
  beat('A quiet toast says what was saved. Done.', { toast: `${ROWS.length} rows saved to ${card.name} ···${card.mask}` }, PACE.toast),
];

/* ---------- the scenarios (the test cases) ---------- */

export const SCENARIOS = [
  {
    id: 'local',
    title: 'Read free, known bank',
    blurb: 'A Chase PDF, read on this computer: every box ticks, the card is confirmed, the month fills.',
    files: [{ name: 'Statement_Oct_2026.pdf', kind: 'pdf' }],
    beats: [
      ...dropped('Statement_Oct_2026.pdf'),
      ...opened(),
      ...found(CARDS.freedom),
      ...readRows(),
      ...sorted(),
      ...totals(),
      beat('All six ticked: the rail holds still for a beat so the result can be seen.', {}, 700),
      ...openDialog('free', CARDS.freedom),
      ...confirmAndLand('free', CARDS.freedom),
    ],
  },
  {
    id: 'password',
    title: 'Password: wrong, then right',
    blurb: 'A locked PDF: the padlock sits on the sheet, a wrong password shakes it, the right one lifts it.',
    files: [{ name: 'eStatement_Oct.pdf', kind: 'pdf' }],
    beats: [
      ...dropped('eStatement_Oct.pdf'),
      work('open', 'Open: the sheet tries to open…'),
      beat('It’s locked. A padlock settles on the sheet, Open turns amber (not red: nothing is wrong), and the password field appears in the lane.', { st: ['open', 'ask', 'Has a password'], sheet: { kind: 'pdf', bank: null, locked: true }, lane: { kind: 'lock', state: 'locked' } }, 900),
      ask('Type the password and press Unlock.', 'unlock', { lane: { kind: 'lock', state: 'locked', typed: 'wrongpass' } }),
      beat('Unlocking: the shackle strains…', { lane: { kind: 'lock', state: 'busy', typed: 'wrongpass' } }, 800),
      beat('Wrong one: the padlock shakes, the field tints red and says so in words. The file stays put.', { lane: { kind: 'lock', state: 'wrong', typed: 'wrongpass' } }, 1300),
      ask('Try again with the right one.', 'unlock', { lane: { kind: 'lock', state: 'retry', typed: 'right1234' } }),
      beat('Unlocking…', { lane: { kind: 'lock', state: 'busy', typed: 'right1234' } }, 800),
      beat('Right: the shackle lifts and the lock fades off the sheet. “Remembered on this computer” under the field.', { lane: { kind: 'lock', state: 'open' }, sheet: { kind: 'pdf', bank: null, locked: false } }, 1100),
      tick('open', 'Unlocked · remembered'),
      ...found(CARDS.freedom),
      ...readRows(),
      ...sorted(),
      ...totals(),
      ...openDialog('free', CARDS.freedom),
      ...confirmAndLand('free', CARDS.freedom),
    ],
  },
  {
    id: 'remembered',
    title: 'Password remembered',
    blurb: 'A locked PDF this computer already has the password for: the key turns by itself.',
    files: [{ name: 'eStatement_Nov.pdf', kind: 'pdf' }],
    beats: [
      ...dropped('eStatement_Nov.pdf'),
      work('open', 'Open: a padlock appears on the sheet…', { sheet: { kind: 'pdf', bank: null, locked: true } }),
      beat('…and a key turns in it by itself: a remembered password opened it. No question asked.', { lane: { kind: 'lock', state: 'open', remembered: true }, sheet: { kind: 'pdf', bank: null, locked: false } }, 1200),
      tick('open', 'Remembered password'),
      ...found(CARDS.freedom),
      ...readRows(),
      ...sorted(),
      ...totals(),
      ...openDialog('free', CARDS.freedom),
      ...confirmAndLand('free', CARDS.freedom),
    ],
  },
  {
    id: 'claude',
    title: 'Unknown bank → Read with Claude',
    blurb: 'The free reader doesn’t know the bank: it asks first, then Claude reads only the transaction pages.',
    files: [{ name: 'northwind-oct-2026.pdf', kind: 'pdf' }],
    beats: [
      ...dropped('northwind-oct-2026.pdf'),
      ...opened(),
      work('find', 'Find the card: the magnifier sweeps the header and finds a mark it doesn’t know.'),
      beat('A “?” lifts off the sheet. Find the card turns amber: a question, not a failure.', { st: ['find', 'ask', 'A bank it doesn’t read'], sheet: { kind: 'pdf', bank: '?', locked: false }, lane: { kind: 'offer' } }, 900),
      ask('The offer, in the lane: “Claude can read it: its transaction pages go to Anthropic, a few cents. Only if you say so.”', 'claude', {}),
      beat('Yes: the box re-labels itself “By Claude” and the sheet gets Claude’s spark in its corner.', { st: ['find', 'done', 'Claude will read it'], sheet: { kind: 'pdf', bank: '?', locked: false, claude: true }, lane: null }, 700),
      ...readRows('claude'),
      tick('find', `${CARDS.northwind.issuer}`, { sheet: { kind: 'pdf', bank: CARDS.northwind.issuer, locked: false, claude: true } }),
      ...sorted(),
      ...totals(),
      ...openDialog('claude', CARDS.northwind),
      ...confirmAndLand('claude', CARDS.northwind, 'create'),
    ],
  },
  {
    id: 'claude-fail',
    title: 'Claude can’t run',
    blurb: 'Read with Claude, but no key on this computer: it stops at Read rows and says so in plain words.',
    files: [{ name: 'northwind-oct-2026.pdf', kind: 'pdf' }],
    beats: [
      ...dropped('northwind-oct-2026.pdf'),
      ...opened(),
      work('find', 'Find the card: a mark it doesn’t know.'),
      beat('Amber, with the offer in the lane.', { st: ['find', 'ask', 'A bank it doesn’t read'], sheet: { kind: 'pdf', bank: '?', locked: false }, lane: { kind: 'offer' } }, 900),
      ask('Read with Claude.', 'claude', {}),
      work('rows', 'Read rows, by Claude: the pages lift off the sheet…', { st: ['find', 'ask', 'For Claude'], lane: { kind: 'claude', sent: 0, total: 3, cost: 0 } }),
      beat('…and fall back. Read rows stops red. Find the card stays amber, never a false tick. The lane says what to do, in words.', {
        st: ['rows', 'stop', 'Claude isn’t set up'],
        lane: { kind: 'stop', title: 'Claude isn’t set up on this computer', message: 'Add a Claude key in Settings → Claude, then try again. Nothing was sent.', actions: [{ id: 'settings', label: 'Open Settings' }, { id: 'later', label: 'Not now' }] },
      }, 1400),
      ask('Not now: the boxes fold into a card in “Needs you”, with the same two buttons and Delete.', 'later', {}),
      beat('Folded away: it waits in “Needs you” at the drop zone’s full width.', { phase: 'drop', lane: null, summary: [{ name: 'northwind-oct-2026.pdf', status: 'needs', note: 'Claude isn’t set up' }] }, 1400),
    ],
  },
  {
    id: 'csv',
    title: 'CSV: pick its card',
    blurb: 'A CSV skips Open, prints no card and no totals: those boxes say why, then you pick the card.',
    files: [{ name: 'activity.csv', kind: 'csv' }],
    beats: [
      beat('“activity.csv” drops in: the sheet is a grid, not a page.', { phase: 'read', st: ['upload', 'active'], sheet: { kind: 'csv', bank: null, locked: false } }, 900),
      tick('upload', 'activity.csv'),
      beat('Open isn’t needed for a CSV: the box greys and says so, quickly.', { st: ['open', 'skip', 'Not needed'] }, 500),
      beat('Find the card: a CSV names no card. Greyed, with the reason.', { st: ['find', 'skip', 'A CSV has no card'] }, 500),
      ...readRows(),
      ...sorted(),
      beat('Check totals: a CSV prints none. Greyed.', { st: ['totals', 'skip', 'No printed totals'] }, 500),
      ...openDialog('csv', CARDS.everyday),
      ...confirmAndLand('csv', CARDS.everyday, 'pick'),
    ],
  },
  {
    id: 'mismatch',
    title: 'Totals don’t match',
    blurb: 'The rows add up to $13.00 less than the statement printed: amber, then Review shows where.',
    files: [{ name: 'Statement_Oct_2026.pdf', kind: 'pdf' }],
    beats: [
      ...dropped('Statement_Oct_2026.pdf'),
      ...opened(),
      ...found(CARDS.freedom),
      ...readRows(),
      ...sorted(),
      ...totals(false),
      ...openDialog('free', CARDS.freedom, { mismatch: 1300 }),
      ...confirmAndLand('free', CARDS.freedom, 'confirm', { mismatch: 1300 }),
    ],
  },
  {
    id: 'duplicate',
    title: 'Already on file',
    blurb: 'The exact file was imported before: no reading at all; the sheet flies to its month, which blinks.',
    files: [{ name: 'Statement_Oct_2026.pdf', kind: 'pdf' }],
    beats: [
      beat('“Statement_Oct_2026.pdf” drops in…', { phase: 'read', st: ['upload', 'active'], sheet: { kind: 'pdf', bank: null, locked: false } }, 900),
      beat('…and Upload knows it: same file, already on file. Blue, not red: nothing went wrong.', { st: ['upload', 'warn', 'Already on file'], lane: { kind: 'dup', card: CARDS.freedom, month: 'October 2026' } }, 1500),
      beat('The sheet flies to the month it belongs to; that tile blinks twice. No toast needed beyond “showing that one”.', { phase: 'landed', lane: null, landed: { card: CARDS.freedom, month: 9, found: true }, toast: 'Already on file · showing October' }, PACE.land),
    ],
  },
  {
    id: 'not-statement',
    title: 'Not a statement',
    blurb: 'A Chase activity list, not a monthly statement: it finds the bank, then stops at Read rows with why.',
    files: [{ name: 'A5A4EDCB-list.pdf', kind: 'pdf' }],
    beats: [
      ...dropped('A5A4EDCB-list.pdf'),
      ...opened(),
      ...found(CARDS.checking),
      work('rows', 'Read rows: the scan line runs down the page and finds no transactions table.'),
      beat('Stops red at Read rows. The lane says what it is and what would work.', {
        st: ['rows', 'stop', 'No statement pages'],
        lane: { kind: 'stop', title: 'This looks like an activity list, not a monthly statement', message: 'Download the monthly statement from Chase to read it free, or let Claude read this one.', actions: [{ id: 'claude', label: 'Read with Claude…' }, { id: 'delete', label: 'Delete', danger: true }] },
      }, 1400),
      ask('Delete: the sheet crumples out of the lane and the drop zone comes back.', 'delete', {}),
      beat('Gone: back to the drop zone, nothing left behind.', { phase: 'drop', lane: null, toast: 'Deleted A5A4EDCB-list.pdf' }, 1400),
    ],
  },
  {
    id: 'refused',
    title: 'Refused file',
    blurb: 'Not a PDF or CSV (or over 20 MB): it bounces off the drop zone. Nothing is kept, so no card later.',
    files: [{ name: 'notes.txt', kind: 'other' }],
    beats: [
      beat('“notes.txt” is dropped…', { phase: 'read', st: ['upload', 'active'], sheet: { kind: 'other', bank: null, locked: false } }, 900),
      beat('…and bounces off: Upload stops red. Only PDF and CSV statements. Nothing was saved, so there’s nothing to delete.', {
        st: ['upload', 'stop', 'Not a statement file'],
        lane: { kind: 'stop', title: 'Only PDF and CSV statements are read', message: 'notes.txt wasn’t kept. Drop a PDF or a CSV.', actions: [{ id: 'ok', label: 'OK' }] },
      }, 1400),
      ask('OK: the drop zone comes back.', 'ok', {}),
      beat('Back to the drop zone.', { phase: 'drop', lane: null }, 900),
    ],
  },
  {
    id: 'multi',
    title: 'Three files at once',
    blurb: 'Several statements dropped together: a queue reads them one by one, no dialog for each, a summary at the end.',
    files: [{ name: 'Statement_Oct_2026.pdf', kind: 'pdf' }, { name: 'eStatement_Nov.pdf', kind: 'pdf' }, { name: 'northwind-oct-2026.pdf', kind: 'pdf' }],
    beats: [
      beat('Three files drop at once: they fan into a queue of chips above the boxes, all three kept.', { phase: 'read', queue: q('reading', 'waiting', 'waiting'), st: ['upload', 'active'], sheet: { kind: 'pdf', bank: null, locked: false } }, 1100),
      tick('upload', 'Statement_Oct_2026.pdf'),
      ...opened(),
      ...found(CARDS.freedom),
      ...readRows(),
      ...sorted(),
      ...totals(),
      beat('File 1 ticks in the queue. With more to go, no dialog opens: the next sheet slides in and the boxes reset.', { queue: q('done', 'reading', 'waiting'), restart: true, lane: null, file: { name: 'eStatement_Nov.pdf', kind: 'pdf' }, sheet: { kind: 'pdf', bank: null, locked: false } }, 1000),
      tick('upload', 'eStatement_Nov.pdf'),
      work('open', 'File 2 is locked, with a remembered password: the key turns by itself.', { sheet: { kind: 'pdf', bank: null, locked: true } }),
      tick('open', 'Remembered password', { sheet: { kind: 'pdf', bank: null, locked: false } }),
      ...found(CARDS.everyday),
      work('rows', 'Read rows…', { lane: { kind: 'rows', of: ROWS.length } }),
      tick('rows', `${ROWS.length} rows`),
      tick('sort', `${ROWS.length - 1} of ${ROWS.length} sorted`),
      tick('totals', 'Every total matches'),
      beat('File 2 ticks. File 3 slides in.', { queue: q('done', 'done', 'reading'), restart: true, lane: null, file: { name: 'northwind-oct-2026.pdf', kind: 'pdf' }, sheet: { kind: 'pdf', bank: null, locked: false } }, 1000),
      tick('upload', 'northwind-oct-2026.pdf'),
      ...opened(),
      work('find', 'An unknown bank. In a batch it doesn’t stop to ask: it marks the chip amber and moves on.'),
      beat('File 3 needs you.', { st: ['find', 'ask', 'A bank it doesn’t read'], queue: q('done', 'done', 'needs'), sheet: { kind: 'pdf', bank: '?', locked: false } }, 900),
      beat('Done: one summary instead of three dialogs. Two read (review them), one needs you (Read with Claude, or later).', {
        phase: 'drop', lane: null, summary: [
          { name: 'Statement_Oct_2026.pdf', status: 'done', note: `${ROWS.length} rows · Freedom Test ···4821` },
          { name: 'eStatement_Nov.pdf', status: 'done', note: `${ROWS.length} rows · Everyday Test ···1009` },
          { name: 'northwind-oct-2026.pdf', status: 'needs', note: 'A bank the free reader doesn’t know' },
        ],
      }, 1800),
    ],
  },
];

function q(...statuses) {
  const names = ['Statement_Oct_2026.pdf', 'eStatement_Nov.pdf', 'northwind-oct-2026.pdf'];
  return statuses.map((status, i) => ({ name: names[i], kind: 'pdf', status }));
}
