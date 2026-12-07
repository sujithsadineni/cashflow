import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uploadDue } from './upload-due.js';

// Cash Magnet: closes the 8th, last statement on file ended Oct 7.
const cm = { lastEnd: '2026-10-07', closingDay: 8 };

test('a statement is upcoming before it closes, and until it has had two days to post (D442)', () => {
  assert.equal(uploadDue(cm, '2026-10-26').status, 'upcoming', 'closes in 13 days');
  assert.equal(uploadDue(cm, '2026-10-20').status, 'later', 'more than two weeks off');
  assert.equal(uploadDue(cm, '2026-11-08').status, 'upcoming', 'closes today: not posted yet');
  assert.equal(uploadDue(cm, '2026-11-09').status, 'upcoming', 'a day after: still posting');
  assert.deepEqual({ ...uploadDue(cm, '2026-11-09') }, {
    closes_on: '2026-11-08', ready_on: '2026-11-10', expected_by: '2026-11-18', period_start: '2026-10-08', status: 'upcoming', days_overdue: 0,
  });
});

test('ready two days after it closes, late ten days after, counting late days from then', () => {
  assert.equal(uploadDue(cm, '2026-11-10').status, 'ready');
  assert.equal(uploadDue(cm, '2026-11-18').status, 'ready', 'the tenth day is still on time');
  const late = uploadDue(cm, '2026-11-25');
  assert.equal(late.status, 'late');
  assert.equal(late.days_overdue, 7);
});

test('no closing day: a month after the last statement; a month-end day lands on the month end', () => {
  assert.equal(uploadDue({ lastEnd: '2026-10-16' }, '2026-11-12').closes_on, '2026-11-16');
  assert.equal(uploadDue({ lastEnd: '2026-10-31', closingDay: 31 }, '2026-11-12').closes_on, '2026-11-30');
  assert.equal(uploadDue({ lastEnd: '2026-12-31', closingDay: 31 }, '2027-01-12').closes_on, '2027-01-31');
});
