import { test } from 'node:test';
import assert from 'node:assert/strict';

import { redactPan, luhn } from './redact.js';

test('redacts a plain unbroken PAN', () => {
  assert.equal(redactPan('Card ending 4111111111111111 was used'), 'Card ending [redacted] was used');
});

test('redacts a space-grouped PAN, the real-world case a plain digit-run regex misses', () => {
  assert.equal(redactPan('Account# 4111 1111 1111 1111'), 'Account# [redacted]');
});

test('redacts a hyphen-grouped PAN', () => {
  assert.equal(redactPan('4111-1111-1111-1111'), '[redacted]');
});

test('does not touch a phone number', () => {
  assert.equal(redactPan('Call 555-010-0199 for support'), 'Call 555-010-0199 for support');
});

test('does not touch a ZIP+4', () => {
  assert.equal(redactPan('Anytown NC 27000-0002'), 'Anytown NC 27000-0002');
});

test('does not touch a 12-digit checking account number', () => {
  assert.equal(redactPan('Account number: 4000 1234 5678'), 'Account number: 4000 1234 5678');
});

test('does not touch an ordinary dollar amount', () => {
  assert.equal(redactPan('Total: $1,234.56'), 'Total: $1,234.56');
});

test('passes through null', () => {
  assert.equal(redactPan(null), null);
});

test('a store number beside its phone is the length of a card but not one: kept (D449)', () => {
  assert.equal(redactPan('BIG BOX WHSE #0187 770-555-0142 GA'), 'BIG BOX WHSE #0187 770-555-0142 GA');
  assert.equal(redactPan('CORNER STORE 1234 5678901235 TX'), 'CORNER STORE 1234 5678901235 TX');
});

/**
 * A card-shaped number for a test: a network's prefix, filled to `length` and given the Luhn
 * check digit. Made at run time so no card-number shape sits in the source (the leak scan,
 * scripts/leak-scan.mjs, rightly refuses those).
 */
function cardLike(prefix, length) {
  const body = prefix.padEnd(length - 1, '0');
  for (let d = 0; d <= 9; d++) if (luhn(body + d)) return body + d;
  return null;
}
const group = (digits, sizes, sep = ' ') => { const out = []; let i = 0; for (const n of sizes) { out.push(digits.slice(i, i + n)); i += n; } return out.join(sep); };

test('a Luhn-valid run is still a card, however it is grouped (D449)', () => {
  assert.equal(redactPan('ref 4242 4242 4242 4242'), 'ref [redacted]');
  assert.equal(redactPan(`ref ${group(cardLike('3782', 15), [4, 6, 5], '-')}`), 'ref [redacted]', 'a 15-digit card');
});

test('store numbers, merchant references and location numbers are not cards (D472)', () => {
  // Shapes from real statement lines, digits made up, each Luhn-valid and starting 2–6 so D449's rule blanked them.
  const lines = [
    'TACO BELL 030712   919-555-0108 GA', // a store number and its phone: 6-3-3-4
    'AplPay CORNER CAFE 400000000000004 MAPLETON NC', // a 15-digit merchant reference not starting 34/37
    'MINI MART 41000 00000000003 FT WORTH TX', // 5-11
    'POST OFFICE 4000000006 941 W MAIN ST CA USA', // 10-3
  ];
  for (const line of lines) assert.equal(redactPan(line), line);
});

test('every real card shape is still blanked (D472)', () => {
  const amex = cardLike('3782', 15);
  const pans = ['4111111111111111', '4111 1111 1111 1111', amex, group(amex, [4, 6, 5]), '5555555555554444',
    cardLike('2223', 16), cardLike('6011', 16), cardLike('3056', 14), cardLike('4222', 13), cardLike('3530', 16)];
  for (const pan of pans) assert.equal(redactPan(`card ${pan} here`), 'card [redacted] here', pan);
});
