import { holderName, personForHolder } from './holder-name.js';

/** "Someone new…" in the person picker: added to People with the account. */
export const NEW_PERSON = 'new';
const TYPE_WORD = { CHECKING: 'Checking', SAVINGS: 'Savings', CREDIT_CARD: 'Card', INVESTMENT: 'Investment' };

/**
 * A new account's form, filled from what was read off the statement (D508): the statement's own
 * new-account form and Import's Find the card popup both start here, so they can't drift apart.
 * The printed holder picks the person; one nobody matches is someone new, never quietly the first
 * person in People.
 */
export function newAccountDraft(batch, people) {
  const holderMatch = personForHolder(batch.detected_holder, people);
  return {
    person_id: String(holderMatch?.id ?? (batch.detected_holder ? NEW_PERSON : people[0]?.id ?? NEW_PERSON)),
    new_person: holderName(batch.detected_holder),
    // A bank statement often prints no product name: the bank and the kind of account will do.
    name: batch.detected_account_name ?? ([batch.detected_issuer, TYPE_WORD[batch.detected_account_type]].filter(Boolean).join(' ') || ''),
    issuer: batch.detected_issuer ?? '',
    // A CSV says nothing about what it came from: the person picks, rather than a
    // silent "Credit card" that reads a bank file's money the wrong way round.
    account_type: batch.detected_account_type ?? (batch.file_type === 'CSV' ? '' : 'CREDIT_CARD'),
    mask: batch.detected_mask ?? '',
  };
}

/** Why the draft can't be created yet, in a few words; null when it can. */
export function draftBlocked(form, { limitText = '', limitNeeded = false } = {}) {
  if (form.person_id === NEW_PERSON && !form.new_person.trim()) return 'Give the new person a name';
  if (!form.account_type) return 'Pick its type';
  if (!form.name.trim()) return 'Give the account a name';
  if (form.mask && !/^\d{4}$/.test(form.mask)) return 'Last 4 should be 4 digits';
  if (limitNeeded && limitText.trim() && !(Number(limitText.replace(/[$,\s]/g, '')) > 0)) return 'The limit should be a number, like 5,000';
  return null;
}
