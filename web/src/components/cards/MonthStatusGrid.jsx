import { motion, useReducedMotion } from 'motion/react';

/**
 * The shared piece behind both statement calendars in the app: a
 * year stepper, a legend, and a 12-box Jan-Dec grid colored by
 * whether an account has a statement on file that month. Extracted
 * from `StatementCalendar.jsx` (the Cards page's per-account view)
 * so the Statements page's new per-account grid doesn't reimplement
 * the same three-state color logic a second time — only the caller's
 * data source and what a click does differ.
 *
 * Full month names, not abbreviations (Jan/Feb/...) — asked for
 * directly after seeing the abbreviated mockup. 3 columns (4 rows)
 * rather than the original 4x3, with larger tiles — also direct
 * feedback, once the Statements page had a centered column with room
 * to give each button more presence. Widened again a step later
 * (`max-w-sm` -> `max-w-3xl`) once a real screenshot showed most of
 * that column still sitting empty next to the grid.
 *
 * Each tile carries two lines, not one: the month name stays full
 * ("January"), and a small "Statement" caption underneath is what's
 * new — asked for directly ("change name to jan-statement"), read
 * here as "this button should say what it is, not just which month."
 * Kept the full name rather than reverting to "Jan" for it, since
 * that was itself a direct ask two steps ago; the caption adds the
 * word without undoing that one.
 *
 * Which states are actually clickable is the one thing callers do
 * differ on: the Cards page calendar sends you to /import from a
 * missing or upcoming tile (nothing to do on an uploaded one yet);
 * the Statements page grid opens the statement itself from an
 * uploaded tile instead, and has nowhere else to send a missing/
 * upcoming click since the upload form already lives on that same
 * page. `clickableStates` controls only the hover affordance
 * (pointer cursor, brighten-on-hover) — `onTileClick` always fires
 * either way, so a caller can still act on any state; this just
 * keeps the cursor from promising an action that doesn't exist.
 *
 * `disabled` is the Statements page's other need: before any account
 * is picked there's no "this month" fact to color the grid with at
 * all, so every tile goes neutral (the `faint` token, the same one
 * the design system already reserves for disabled/inactive text)
 * instead of showing real colors for whichever account happened to
 * load first. The Cards page never needs this — it always has an
 * account by the time this renders — so it just never passes it.
 *
 * `compact` is the Cards page's own need, the opposite direction from
 * the "bigger tiles" feedback above: that page sits the grid next to
 * a single-card carousel with much less vertical room than the
 * Statements deck has, so the grid there shouldn't tower over it.
 * Smaller padding, no "Statement" caption line, and month names
 * abbreviated to three letters — the abbreviation undoes the earlier
 * full-name decision, but that feedback was about THIS SAME grid at
 * its large size, where a tile has room to spell "September" out;
 * compact tiles are roughly a third that width, too narrow for it.
 *
 * `glow` (D274) is a Map of month key → { tone, title }: a statement saved
 * for that month doesn't add up to the cent (tone 'off', oxblood) or can't
 * be checked ('warn', amber). The tile glows and its tooltip says why.
 *
 * `notes` (D275) is a Map of month key → a few words added to the tooltip,
 * like the earlier card a statement was printed on.
 */

/**
 * A statement landing on its month (D324): the tile fills from the bottom
 * while an arrow rises through it, then a ring settles out. Plays once, in
 * every design (it answers the owner's own upload, like D171's reveal);
 * under Reduce Motion the tile just turns uploaded.
 */
/*
 * `fill` (D325): how far the upload has got, 0 to 1, when it follows the
 * reading boxes: the tile fills a step as each box finishes, the arrow keeps
 * rising until it's full, then the ring settles. Without it, the one-shot
 * landing as before.
 */
function Landing({ fill = null }) {
  const level = fill ?? 1;
  const full = level >= 1;
  return (
    <>
      <motion.span aria-hidden="true" className="absolute inset-x-0 bottom-0 bg-earn/30"
        initial={{ height: '0%' }} animate={{ height: `${level * 100}%` }}
        transition={fill == null ? { duration: 1.1, delay: 0.2, ease: [0.2, 0.8, 0.2, 1] } : { duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }} />
      <motion.svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" className="absolute left-1/2 top-1/2 -ml-[11px] text-earn"
        initial={{ y: 30, opacity: 0 }} animate={{ y: [30, -6, -34], opacity: [0, 1, 0] }}
        transition={fill == null || full ? { duration: 1.3, ease: 'easeOut' } : { duration: 1.4, ease: 'easeOut', repeat: Infinity, repeatDelay: 0.25 }}>
        <path d="M12 19V5M6 11l6-6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </motion.svg>
      {full && (
        <motion.span aria-hidden="true" className="absolute inset-0 rounded-[inherit] ring-2 ring-earn"
          initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0] }} transition={{ duration: 0.9, delay: fill == null ? 1.1 : 0.5 }} />
      )}
    </>
  );
}

/**
 * A statement uploaded again, already on file (D325): its month (or its card
 * in Import's list) blinks a blue ring three times. Blue, not the landing's
 * green: nothing new arrived. Under Reduce Motion the ring just shows.
 */
export function FoundRing({ className = 'rounded-[inherit]', wash = 'bg-info/45' }) {
  const still = useReducedMotion();
  return (
    <motion.span aria-hidden="true" className={`pointer-events-none absolute inset-0 z-10 ${wash} ring-[3px] ring-inset ring-info ${className}`}
      initial={{ opacity: still ? 1 : 0 }} animate={still ? { opacity: 1 } : { opacity: [0, 1, 0.1, 1, 0.1, 1] }}
      transition={{ duration: 2.2, ease: 'easeInOut' }} />
  );
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// Quiet (D268): a card sends no statement for a month with no activity, so there's nothing to upload.
// Ask (D269): nothing proves it either way; outlined, so it doesn't read as a firm "missing".
const STATE_CLASS = {
  // On file: a quiet earn tint, not a solid block (D484) — readable in dark, and Missing stays the loud one.
  uploaded: 'bg-earn/10 text-earn',
  // A month still to come isn't a warning (D313): a quiet outline, so only Missing reads as one.
  upcoming: 'border border-dashed border-rule-str text-muted',
  missing: 'bg-spend text-paper',
  quiet: 'bg-faint text-paper',
  ask: 'border-2 border-spend text-spend',
  before: 'bg-band text-faint',
};
const STATE_NOTE = { quiet: 'No activity', ask: 'Was there one?', before: 'Before' };

const STATE_LABEL = {
  uploaded: 'Statement on file',
  upcoming: 'Not due yet',
  missing: 'No statement uploaded',
  quiet: 'No activity, so no statement',
  ask: 'Was there a statement? See Review → Silent months',
  before: 'Before the first statement',
};

function YearArrow({ direction, onClick, disabled }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={direction === 'left' ? 'Previous year' : 'Next year'}
      className="flex size-6 shrink-0 items-center justify-center rounded-full border border-rule
                 text-muted transition-colors hover:bg-band disabled:cursor-not-allowed disabled:opacity-30"
    >
      <svg width="7" height="11" viewBox="0 0 9 14" fill="none" aria-hidden="true"
           style={direction === 'right' ? { transform: 'scaleX(-1)' } : undefined}>
        <path d="M8 1L1.5 7L8 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

export function MonthStatusGrid({
  year,
  uploadedMonths,
  states = null,
  glow = null,
  notes = null,
  onPrevYear,
  onNextYear,
  canGoPrevYear,
  canGoNextYear,
  onTileClick,
  clickableStates = ['upcoming', 'missing'],
  disabled = false,
  compact = false,
  landing = null,
  landingFill = null,
  found = null,
  pending = null,
  still = false,
  openedOn = null,
}) {
  const now = new Date();
  const todayYM = now.getFullYear() * 12 + (now.getMonth() + 1);

  return (
    <div className="flex flex-col items-center">
      <div className={`flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-muted ${
        compact ? 'mb-3 text-xs' : 'mb-5 text-sm'
      }`}>
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-full bg-earn" /> Uploaded</span>
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-full border border-dashed border-rule-str" /> Not due yet</span>
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-full bg-spend" /> Missing</span>
        {states && Object.values(states).includes('quiet') && <span className="flex items-center gap-1.5"><span className="size-3 rounded-full bg-faint" /> No activity</span>}
        {states && Object.values(states).includes('ask') && <span className="flex items-center gap-1.5"><span className="size-3 rounded-full border-2 border-spend" /> Was there one?</span>}
      </div>

      <div className={`flex items-center gap-3 ${compact ? 'mb-2' : 'mb-4'}`}>
        <YearArrow direction="left" onClick={onPrevYear} disabled={disabled || !canGoPrevYear} />
        <div className="w-12 text-center text-sm font-medium text-ink tnum">{year}</div>
        <YearArrow direction="right" onClick={onNextYear} disabled={disabled || !canGoNextYear} />
      </div>

      <div className={`grid grid-cols-3 ${compact ? 'w-full max-w-sm gap-3' : 'max-w-3xl gap-6'}`}>
        {MONTHS.map((label, i) => {
          const month = i + 1;
          const key = `${year}-${String(month).padStart(2, '0')}`;
          // A card's months come judged from the server (D269); other accounts use what's on file.
          const judged = states
            ? states[key] ?? (todayYM <= year * 12 + month ? 'upcoming' : 'before')
            : uploadedMonths.has(key) ? 'uploaded' : todayYM <= year * 12 + month ? 'upcoming' : 'missing';
          // Before the "Member since" its statements print, the account didn't exist yet (D393):
          // grey, not a missing statement. A month with a statement on file keeps it.
          const beforeOpening = Boolean(openedOn) && key < openedOn.slice(0, 7) && judged !== 'uploaded';
          const state = beforeOpening ? 'before' : judged;
          const clickable = !disabled && (clickableStates.includes(state) || Boolean(pending?.has(key)));
          const lands = !disabled && !still && landing?.has(key);
          // Read and waiting for review (D324): on file, not saved yet; outlined in the uploaded colour.
          const waits = !disabled && !lands && state !== 'uploaded' && pending?.has(key);
          return (
            <button
              key={month}
              type="button"
              onClick={() => { if (!disabled) onTileClick?.(state, key); }}
              title={disabled ? undefined : `${label} ${year} — ${pending?.has(key) && state !== 'uploaded' ? 'Read, waiting for review' : glow?.get(key)?.title ?? (beforeOpening ? 'Before the account opened' : STATE_LABEL[state])}${notes?.get(key) ? ` · ${notes.get(key)}` : ''}`}
              data-state={disabled ? 'disabled' : state}
              className={`month-tile relative flex flex-col items-center justify-center overflow-hidden text-center transition-transform ${
                compact ? 'gap-0.5 rounded-lg px-3 py-4' : 'gap-1.5 rounded-xl px-4 py-8'
              } ${disabled ? 'border border-dashed border-rule text-faint' : lands ? 'bg-earn/10 text-earn' : waits ? 'border-2 border-earn text-earn' : STATE_CLASS[state]} ${
                clickable ? 'cursor-pointer hover:brightness-110' : ''
              } ${!disabled && glow?.has(key) ? (glow.get(key).tone === 'off' ? 'tally-glow' : 'tally-glow-warn') : ''}`}
            >
              {lands && <Landing fill={landingFill} />}
              {!disabled && found?.has(key) && <FoundRing />}
              <span className={`relative font-semibold tnum ${compact ? 'text-base' : 'text-lg'}`}>{compact ? label.slice(0, 3) : label}</span>
              {!compact && (
                <span className={`relative text-xs font-medium ${lands || waits ? 'text-earn' : disabled || state === 'before' ? 'text-faint' : state === 'ask' ? 'text-spend/80' : state === 'upcoming' ? 'text-faint' : state === 'uploaded' ? 'text-earn/75' : 'text-paper/75'}`}>
                  {lands ? (landingFill != null && landingFill >= 1 ? 'Uploaded' : 'Uploading…') : waits ? 'To review' : STATE_NOTE[state] ?? 'Statement'}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
