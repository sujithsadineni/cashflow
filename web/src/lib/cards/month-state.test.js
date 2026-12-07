import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthState } from './month-state.js';

const todayYM = 2026 * 12 + 12; // December 2026
const at = (key, uploaded, extra = {}) => monthState({ key, uploadedMonths: new Set(uploaded), todayYM, ...extra });

test('a bank account: before its first statement is "before", a gap after it is "missing" (D501)', () => {
  assert.equal(at('2026-03', ['2026-11']), 'before', 'a new install\'s first statement: earlier months are not missing');
  assert.equal(at('2026-10', ['2026-11']), 'before');
  assert.equal(at('2026-11', ['2026-11']), 'uploaded');
  assert.equal(at('2026-09', ['2026-08', '2026-11']), 'missing', 'a real gap still shows');
  assert.equal(at('2026-12', ['2026-11']), 'upcoming');
  assert.equal(at('2026-05', []), 'before', 'no statements yet: nothing is missing');
});

test('server-judged card months and "Member since" keep working', () => {
  assert.equal(at('2026-04', [], { states: { '2026-04': 'missing' } }), 'missing');
  assert.equal(at('2026-04', [], { states: {} }), 'before');
  assert.equal(at('2026-09', ['2026-08', '2026-11'], { openedOn: '2026-10-02' }), 'before', 'before the account opened');
});
