import { motion } from 'motion/react';
import { formatMoney } from '../../api';

/**
 * The Alerts dashboard's four tiles (D318). The alerts themselves are AlertInbox.jsx (D443).
 */

const TILE = {
  pay: { label: 'Pay', icon: <path d="M2.5 5.5h11v7h-11zM2.5 8h11" /> },
  upload: { label: 'Upload', icon: <path d="M8 11V3.5M5 6.5l3-3 3 3M3 12.5h10" /> },
  bills: { label: 'Bills', icon: <path d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2M3.5 3v2.5H6" /> },
  review: { label: 'Review', icon: <path d="m3.5 8.5 3 3 6-7" /> },
};

/** The four tiles: what to pay, upload, chase and match. Tapping one shows only its cards. */
export function Tiles({ totals, active, onPick, still }) {
  const value = {
    pay: totals.pay.count ? formatMoney(totals.pay.cents) : 'Nothing',
    // None ready: how many close in the next two weeks (D444), so the tile isn't blank while they're coming.
    upload: totals.upload.count ? `${totals.upload.count}` : totals.upload.soon ? `${totals.upload.soon}` : 'None',
    bills: totals.bills.count ? `${totals.bills.count}` : 'None',
    review: totals.review.count ? `${totals.review.count}` : 'None',
  };
  const note = {
    pay: totals.pay.count ? `${totals.pay.count} ${totals.pay.count === 1 ? 'bill' : 'bills'} due` : 'due soon',
    // "None statements late" read wrong (D428): with nothing late, the note says so in its own words.
    // Ready two days after closing, not only late (D442).
    upload: totals.upload.count
      ? `${totals.upload.count === 1 ? 'statement' : 'statements'} to upload${totals.upload.soon ? ` · ${totals.upload.soon} closing soon` : ''}`
      : totals.upload.soon ? 'closing soon · none ready yet' : 'nothing to upload',
    bills: totals.bills.cents ? `${formatMoney(totals.bills.cents)} not charged` : 'nothing missed',
    review: totals.review.count ? 'to match or approve' : 'nothing waiting',
  };
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {Object.entries(TILE).map(([key, t], i) => {
        const on = active === key;
        const empty = !totals[key].count && !totals[key].soon;
        return (
          <motion.button
            key={key} type="button" onClick={() => onPick(on ? null : key)} aria-pressed={on}
            initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', bounce: 0, duration: 0.4, delay: 0.04 * i }}
            whileHover={still ? undefined : { y: -2 }} whileTap={still ? undefined : { scale: 0.98 }}
            className={`flex min-h-[7.5rem] flex-col rounded-[20px] border border-rule bg-raised p-4 text-left transition-shadow ${on ? 'ring-2 ring-rule-str' : ''} ${empty ? 'opacity-60' : ''}`}
          >
            <span className="flex items-center gap-1.5 text-[13px] font-medium text-muted">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{t.icon}</svg>
              {t.label}
            </span>
            <span className="mt-auto font-mono text-[26px] leading-tight font-semibold text-ink tnum">{value[key]}</span>
            <span className="text-[12px] text-muted">{note[key]}</span>
          </motion.button>
        );
      })}
    </div>
  );
}
