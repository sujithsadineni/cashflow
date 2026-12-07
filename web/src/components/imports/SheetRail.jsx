import { motion } from 'motion/react';
import { useReplay } from './use-replay';
import { Sheet, Stations } from '../upload-studio/Scene';
import { useWide } from '../../hooks/use-wide';

/**
 * Import's New style (owner's request, Nov 25; chosen on /upload-preview): the file as a sheet
 * beside the six boxes, each box acting on it (a padlock, the bank's mark lifting off, a scan
 * line, its lines turning their categories' colours). Same props and the same replay as
 * ReadingStages (useReplay), so the page swaps one for the other; Old stays until the owner
 * drops it.
 */

// The rail's box keys (lib/imports/reading-stages) to the sheet's.
const ID = { upload: 'upload', open: 'open', find: 'find', read: 'rows', sort: 'sort', check: 'totals' };

export function SheetRail({ reading, accountName, label, still, onSettled, onClose, fix, stopRef, onStopClick, onAsk, onProgress }) {
  const { view, stopped, asking, askAt, waiting, skippable, skip } = useReplay(reading, { accountName, label, still, onSettled, onAsk, onProgress });
  const desktop = useWide('(min-width: 768px)');

  // What each box shows, which isn't always where the read stopped (`view`):
  // - Claude was asked and the read stopped: the free reader never knew this bank, so Find the
  //   card isn't a tick (the gap found on Nov 25: it said "A bank it reads").
  // - A file already on file isn't a failure: blue, and the page shows the one on file.
  // - A stop that's really a question shows amber, not red: a password to type, or a bank only
  //   Claude reads. Red is kept for a stop with nothing to answer.
  const locked = /password/i.test(reading.error?.message ?? '');
  const question = (b) => b.state === 'stop' && (b.key === 'find' || (b.key === 'open' && locked));
  const boxes = view.map((b) => (reading.claude && reading.error && b.key === 'find' && b.state === 'done'
    ? { ...b, state: 'ask', note: 'For Claude' }
    : b.state === 'stop' && b.key === 'upload' && reading.error?.existing ? { ...b, state: 'done' }
      : question(b) ? { ...b, state: 'ask' } : b));
  const stations = Object.fromEntries(boxes.map((b) => [ID[b.key], { status: b.state, note: b.note, title: b.title }]));
  const at = (key) => view.find((b) => b.key === key)?.state; // where the read really stopped

  const wrongPassword = /didn.t open/i.test(reading.error?.message ?? '');
  const found = ['done', 'ask', 'warn'].includes(boxes.find((b) => b.key === 'find')?.state);
  const sheet = {
    kind: reading.fileType === 'CSV' ? 'csv' : 'pdf',
    bank: at('find') === 'stop' ? '?' : found ? (reading.facts?.card?.issuer ?? (reading.claude ? '?' : null)) : null,
    locked: at('open') === 'stop' && locked,
    claude: Boolean(reading.claude),
  };

  // The stopped box (a password to type) or the box asking about the card anchors its popup.
  const stopKey = view.find((b) => b.state === 'stop')?.key;
  const anchorKey = stopKey ?? (waiting && askAt !== -1 ? boxes[askAt].key : null);
  const anchor = anchorKey && {
    id: ID[anchorKey],
    ref: stopRef,
    onClick: stopKey ? (stopped ? onStopClick : undefined) : asking ? onAsk : undefined,
  };

  return (
    <div role="status" aria-live="polite" className="@container">
      <div onClick={skip} title={skippable ? 'Click to skip' : undefined}
        className={`flex ${desktop ? 'items-center' : 'items-start'} gap-4 ${skippable ? 'cursor-pointer' : ''}`}>
        <Sheet sheet={sheet} stations={stations} lane={{ state: wrongPassword ? 'wrong' : 'locked' }} still={still} />
        <Stations stations={stations} phone={!desktop} still={still} anchor={anchor} look="objects-lively" />
        {stopped && onClose && (
          <button type="button" onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label="Choose another file" title="Choose another file"
            className="flex size-8 shrink-0 items-center justify-center self-start rounded-full bg-band text-muted transition-colors hover:text-ink md:self-center">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2 2 10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        )}
      </div>
      {/* On a phone the fix's words go on top and its buttons under them, never a one-word column beside them. */}
      {stopped && fix && (
        <motion.div initial={still ? false : { opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}
          className={desktop ? '' : '[&>*]:flex-col [&>*]:items-stretch'}>{fix}</motion.div>
      )}
    </div>
  );
}

/**
 * Several statements dropped at once (New style): one summary instead of a dialog each. Each
 * row reads its upload's live status, so an unlock or a Claude read from here updates it.
 * Needs-you first, then the ones read and ready to review.
 */
export function BatchSummary({ rows, batches, still, onReview, onUnlock, onClaude, onShow, onDismiss }) {
  const live = rows.map((r) => {
    const b = batches.find((x) => x.id === r.batchId);
    const status = b?.status;
    if (r.status === 'on_file') return { ...r, kind: 'info', note: 'Already on file', action: ['Show it', () => onShow(r.batchId)] };
    if (!b) return { ...r, kind: 'needs', note: r.note, action: null };
    if (status === 'APPROVED') return { ...r, kind: 'done', note: `${b.rows_approved} rows saved`, action: ['Open', () => onReview(b.id)] };
    if (status === 'REVIEW') return { ...r, kind: 'done', note: `${b.rows_parsed} rows read · ready to review`, action: ['Review', () => onReview(b.id)] };
    if (status === 'NEEDS_ACCOUNT') return { ...r, kind: 'needs', note: `${b.rows_parsed} rows read · which account is it?`, action: ['Pick its account', () => onReview(b.id)] };
    if (status === 'FAILED' && /password/i.test(b.error_message ?? '')) return { ...r, kind: 'needs', note: 'Has a password', action: ['Unlock…', (e) => onUnlock(b, e.currentTarget)] };
    if (status === 'FAILED' && b.file_type === 'PDF' && b.parse_method === 'local') return { ...r, kind: 'needs', note: r.note, action: ['Read with Claude…', () => onClaude(b)] };
    return { ...r, kind: 'needs', note: r.note, action: null };
  });
  const groups = [['Needs you', live.filter((r) => r.kind === 'needs')], ['Read', live.filter((r) => r.kind !== 'needs')]];
  let n = 0;
  return (
    <div className="mt-3 space-y-3" aria-label="What happened to each file">
      <div className="flex items-center justify-between">
        <p className="text-[13px] text-muted">{rows.length} statements · {live.filter((r) => r.kind === 'done').length} read{live.some((r) => r.kind === 'needs') ? ` · ${live.filter((r) => r.kind === 'needs').length} need you` : ''}</p>
        <button type="button" onClick={onDismiss} className="text-[13px] text-muted hover:text-ink">Done</button>
      </div>
      {groups.filter(([, list]) => list.length).map(([title, list]) => (
        <div key={title} className="space-y-2">
          <p className="text-[12.5px] text-muted">{title}</p>
          {list.map((r) => {
            const i = n++;
            return (
              <motion.div key={`${r.name}-${r.batchId}`} initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: still ? 0 : i * 0.08 }}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-rule bg-raised px-4 py-3">
                <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${r.kind === 'needs' ? 'bg-warn/15 text-warn' : 'bg-info/12 text-info'}`} aria-hidden="true">{r.kind === 'needs' ? '!' : r.kind === 'info' ? 'i' : '✓'}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] text-ink" title={r.name}>{r.name}</p>
                  <p className="text-[12.5px] text-muted">{r.note}</p>
                </div>
                {r.action && <button type="button" onClick={r.action[1]} className="shrink-0 rounded-full bg-band px-3.5 py-1.5 text-[13px] font-medium text-ink hover:bg-rule">{r.action[0]}</button>}
              </motion.div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
