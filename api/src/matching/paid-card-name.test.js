import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardNameParts } from './paid-card-name.js';

const S = { person_id: 1, person_name: 'Sam Rivera', person_nickname: null };
const R = { person_id: 2, person_name: 'Alex Rivera', person_nickname: null };
const cards = [
  { id: 14, issuer: 'Goldman Sachs Bank USA', name: 'Apple Card', nickname: 'Apple', ...S },
  { id: 22, issuer: 'Barclays', name: 'Samsung Galaxy Card', nickname: 'Galaxy', ...S },
  // A reissued Galaxy, closed: the same card, so not a second Galaxy.
  { id: 18, issuer: 'Barclays', name: 'Samsung Galaxy Card', nickname: 'Galaxy', ...S },
  { id: 17, issuer: 'Barclays', name: 'Frontier Airlines World Mastercard', nickname: 'Frontier', ...S },
  { id: 10, issuer: 'Bank of America', name: 'Visa Signature', nickname: 'BofA Visa', ...R },
  { id: 2, issuer: 'Bank of America', name: 'Customized Cash Rewards', nickname: 'BofA Custom', ...S },
  { id: 9, issuer: 'American Express', name: 'Blue Cash Preferred', nickname: 'Amex BCP', ...S },
  { id: 15, issuer: 'American Express', name: 'Blue Cash Everyday', nickname: 'Amex BCE', ...R },
  { id: 13, issuer: 'Zolve', name: 'Zolve Credit Card', nickname: 'Zolve', ...R },
  { id: 12, issuer: 'Zolve', name: 'Zolve Credit Card', nickname: 'Zolve', ...S },
  { id: 5, issuer: 'Bilt', name: 'Bilt Blue Card', nickname: 'Bilt', ...R },
];

test('a paid card is named apart from the other cards at its bank', () => {
  const p = cardNameParts(cards);
  assert.deepEqual(p.get(14), { brand: 'Apple Card' });
  assert.deepEqual(p.get(5), { brand: 'Bilt Blue Card' });
  assert.deepEqual(p.get(18), { brand: 'Barclaycard', card: 'Galaxy' });
  assert.deepEqual(cardNameParts([cards[1], cards[2]]).get(22), { brand: 'Samsung Galaxy Card' }, 'a card and its reissue are one card at the bank');
  assert.deepEqual(p.get(22), { brand: 'Barclaycard', card: 'Galaxy' });
  assert.deepEqual(p.get(17), { brand: 'Barclaycard', card: 'Frontier' });
  assert.deepEqual(p.get(10), { brand: 'Bank of America', card: 'Visa', owner: { name: 'Alex Rivera', nickname: null } });
  assert.deepEqual(p.get(9), { brand: 'Amex', card: 'BCP', owner: { name: 'Sam Rivera', nickname: null } });
  // One short name for both: whose it is tells them apart.
  assert.deepEqual(p.get(13), { brand: 'Zolve', owner: { name: 'Alex Rivera', nickname: null } });
});

test('a card payment says which bank account paid it, apart from the others there', async () => {
  const { bankNameParts } = await import('./paid-card-name.js');
  const p = bankNameParts([
    { id: 8, issuer: 'SoFi', account_type: 'CHECKING', mask: '5207', ...R },
    { id: 4, issuer: 'Bank of America', account_type: 'CHECKING', mask: '5210', ...S },
    { id: 11, issuer: 'Bank of America', account_type: 'CHECKING', mask: '5206', ...R },
    { id: 7, issuer: 'Chase', account_type: 'CHECKING', mask: '5212', ...S },
    { id: 3, issuer: 'Chase', account_type: 'CHECKING', mask: '5504', ...S },
    { id: 21, issuer: 'Robinhood', account_type: 'SAVINGS', mask: '5208', ...S },
  ]);
  assert.deepEqual(p.get(8), { brand: 'SoFi Checking' });
  assert.deepEqual(p.get(11), { brand: 'Bank of America Checking', owner: { name: 'Alex Rivera', nickname: null } });
  assert.deepEqual(p.get(7), { brand: 'Chase Checking', mask: '5212' });
  assert.deepEqual(p.get(21), { brand: 'Robinhood Savings' });
});
