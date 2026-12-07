import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dumpName, isDue, toPrune } from './backup.js';

test('dump names sort by time, and only the newest 30 are kept', () => {
  assert.equal(dumpName(new Date(2026, 9, 9, 18, 3)), 'cashflow-2026-10-09-1803.dump');
  const names = Array.from({ length: 33 }, (_, i) => dumpName(new Date(2026, 0, i + 1, 9, 0)));
  assert.deepEqual(toPrune([...names, 'notes.txt']).sort(), names.slice(0, 3)); // the three oldest; other files untouched
  assert.deepEqual(toPrune(names.slice(0, 5)), []);
});

test('a backup is due with none yet, or once the last was on an earlier day (D432)', () => {
  const at = (y, m, d, h, min = 0) => new Date(y, m - 1, d, h, min).getTime(); // this computer's time
  const now = at(2026, 11, 5, 10, 58);
  assert.equal(isDue(null, now), true);
  assert.equal(isDue(new Date(at(2026, 11, 5, 8, 0)).toISOString(), now), false, 'already today');
  assert.equal(isDue(new Date(at(2026, 11, 4, 10, 59)).toISOString(), now), true, 'yesterday, under 24 hours ago: due');
  assert.equal(isDue(new Date(at(2026, 11, 4, 23, 59)).toISOString(), at(2026, 11, 5, 0, 1)), true, 'just past midnight');
  assert.equal(isDue('2999-01-01T00:00:00Z', now), true, 'a future date is not a backup: due');
  assert.equal(isDue('garbage', now), true, 'an unreadable date: due');
});
