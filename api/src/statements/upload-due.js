/**
 * When an account's next statement is due to be uploaded (D442), from its
 * closing day. Pure; tested in upload-due.test.js.
 *
 *   upcoming  closes within AHEAD_DAYS, or closed but not posted yet
 *   ready     READY_DAYS after it closed: the issuer has posted it, upload it
 *   late      LATE_DAYS after it closed and still not uploaded
 *   later     further off than AHEAD_DAYS (nothing to say yet)
 *
 * Issuers post a statement a day or two after it closes, so "ready" waits two
 * days. Before D442 nothing was said until ten days after the close.
 */

import { nextClose } from './card-dates.js';
import { step } from '../money/bills.js';

export const READY_DAYS = 2;
export const LATE_DAYS = 10;
export const AHEAD_DAYS = 14;

const DAY = 86_400_000;
const utc = (iso) => Date.parse(`${iso}T00:00:00Z`);
const addDays = (iso, n) => new Date(utc(iso) + n * DAY).toISOString().slice(0, 10);
const between = (a, b) => Math.round((utc(b) - utc(a)) / DAY);

/**
 * @param lastEnd     'YYYY-MM-DD', the newest statement's last day on file
 * @param closingDay  the account's closing day (D270, D422), or null: a month after the last
 * @returns { closes_on, ready_on, expected_by, period_start, status, days_overdue }
 */
export function uploadDue({ lastEnd, closingDay = null }, today) {
  const closes_on = closingDay ? nextClose(lastEnd, closingDay) : step(lastEnd, 'MONTHLY');
  const ready_on = addDays(closes_on, READY_DAYS);
  const expected_by = addDays(closes_on, LATE_DAYS);
  const status = today > expected_by ? 'late'
    : today >= ready_on ? 'ready'
    : between(today, closes_on) <= AHEAD_DAYS ? 'upcoming'
    : 'later';
  return {
    closes_on,
    ready_on,
    expected_by,
    // The statement itself (D320): the day after the last one, to the day it closes.
    period_start: addDays(lastEnd, 1),
    status,
    days_overdue: Math.max(0, between(expected_by, today)),
  };
}
