import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendlyStop, notAStatement } from './friendly-stop.js';

test('server-side messages become words the household can act on', () => {
  assert.match(friendlyStop('ANTHROPIC_API_KEY is not set in api/.env'), /Claude isn’t set up/);
  assert.match(friendlyStop('Local parsing failed: No transactions page found'), /activity list/);
  assert.match(friendlyStop('File has no data rows'), /CSV is empty/);
});

test('anything else passes through, without the parser prefix', () => {
  assert.equal(friendlyStop('Local parsing failed: bad table'), 'bad table');
  assert.equal(friendlyStop('Only PDF and CSV statements are accepted'), 'Only PDF and CSV statements are accepted');
  assert.equal(friendlyStop(null), null);
});

test('a file that isn\'t a statement is told apart, so Claude isn\'t offered (D502)', () => {
  assert.equal(notAStatement("This doesn't look like a bank statement: nothing in it reads like balances"), true);
  assert.equal(notAStatement("It isn't from a bank the free reader knows (Bank of America, …)."), false);
  assert.equal(notAStatement(null), false);
});
