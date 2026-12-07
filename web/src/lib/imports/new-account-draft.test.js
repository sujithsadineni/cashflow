import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newAccountDraft, draftBlocked, NEW_PERSON } from './new-account-draft.js';

const people = [{ id: 7, name: 'Alex Sample' }];

test('a new account is filled from the statement (D508)', () => {
  const d = newAccountDraft({ detected_holder: 'ALEX SAMPLE', detected_account_name: 'Sample Rewards', detected_issuer: 'Sample Bank', detected_account_type: 'CREDIT_CARD', detected_mask: '5294' }, people);
  assert.deepEqual(d, { person_id: '7', new_person: 'Alex Sample', name: 'Sample Rewards', issuer: 'Sample Bank', account_type: 'CREDIT_CARD', mask: '5294' });
});

test('someone nobody matches is new; a bank with no product name is named by bank and kind; a CSV picks its type', () => {
  const bank = newAccountDraft({ detected_holder: 'JORDAN EXAMPLE', detected_issuer: 'Sample Bank', detected_account_type: 'CHECKING' }, people);
  assert.equal(bank.person_id, NEW_PERSON);
  assert.equal(bank.name, 'Sample Bank Checking');
  const csv = newAccountDraft({ file_type: 'CSV' }, []);
  assert.equal(csv.account_type, '');
  assert.equal(csv.person_id, NEW_PERSON);
});

test('what stops it being created, in order', () => {
  const ok = { person_id: '7', new_person: '', name: 'Sample Rewards', account_type: 'CREDIT_CARD', mask: '5294' };
  assert.equal(draftBlocked(ok), null);
  assert.equal(draftBlocked({ ...ok, person_id: NEW_PERSON }), 'Give the new person a name');
  assert.equal(draftBlocked({ ...ok, account_type: '' }), 'Pick its type');
  assert.equal(draftBlocked({ ...ok, name: ' ' }), 'Give the account a name');
  assert.equal(draftBlocked({ ...ok, mask: '52' }), 'Last 4 should be 4 digits');
  assert.equal(draftBlocked(ok, { limitNeeded: true, limitText: 'abc' }), 'The limit should be a number, like 5,000');
  assert.equal(draftBlocked(ok, { limitNeeded: true, limitText: '' }), null, 'the limit is optional (D507)');
  assert.equal(draftBlocked(ok, { limitNeeded: true, limitText: '$5,000' }), null);
});
