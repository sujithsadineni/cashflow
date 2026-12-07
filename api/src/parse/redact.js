/**
 * Belt-and-braces PAN scrub, shared by every extraction path.
 *
 * A plain `\d{13,19}` run isn't enough: real statements print card
 * numbers grouped — "4111 1111 1111 1111" or "4111-1111-1111-1111" —
 * which a simple digit-run regex lets straight through. This matches
 * digit groups joined by single spaces or hyphens too, then verifies
 * the digit COUNT (13–19) after stripping separators before redacting,
 * so short things that happen to contain hyphens — phone numbers
 * (555-010-0199, 10 digits), ZIP+4 (27000-0002, 9 digits), a 12-digit
 * checking account number — are left alone. And only a run that passes the
 * card-like start and the Luhn check is a card (D449): a store number
 * beside a phone isn't. D472 made "card-like" what the card networks
 * actually issue (each length's own starting digits) and how cards are
 * printed (one run, or 4-4-4-4 / 4-6-5), after store numbers, Amex merchant
 * references and location numbers kept being blanked.
 */
export function redactPan(text) {
  if (text == null) return null;
  return text.replace(/\b\d[\d\s-]{11,24}\d\b/g, (match) => {
    const digitsOnly = match.replace(/\D/g, '');
    return isCardNumber(digitsOnly) && printedLikeACard(match) ? '[redacted]' : match;
  });
}

/**
 * Is a run of digits printed the way a card number is (D472)? One unbroken run, or in the groups
 * cards are printed in: 4-4-4-4 (and a 17–19-digit card's last group), or Amex's 4-6-5. A store
 * number beside its phone ("1234   919-555-0100": 4-3-3-4), a store and a merchant reference
 * ("12345 67890123456": 5-11) or a location and a ZIP ("1234567890 941": 10-3) isn't one.
 */
export function printedLikeACard(run) {
  const groups = run.trim().split(/[\s-]+/).map((g) => g.length).join('-');
  return /^\d+$/.test(run.trim()) || ['4-4-4-4', '4-6-5', '4-6-4'].includes(groups) || /^4-4-4-4-[1-3]$/.test(groups);
}

/**
 * Could these digits be a payment card (D449)? 13–19 digits, starting 2–6 (Mastercard 2 and 5, Amex
 * 3, Visa 4, Discover 6), passing the Luhn check every real card passes. A store number beside its
 * phone ("#0187 770-555-0142") or a terminal id is the right length but fails one of these, so it's
 * kept; anything that could be a card is still redacted.
 */
export const isCardNumber = (digits) => digits.length >= 13 && digits.length <= 19 && cardPrefix(digits) && luhn(digits);

/**
 * Does the number start the way its length's cards do (D472)? Amex: 15 digits, 34 or 37. Visa: 4
 * (13, 16 or 19 digits). Mastercard: 16, 51–55 or 2221–2720. Discover: 16–19, 6011, 644–649, 65.
 * Diners 36 (14) and JCB 3528–3589 (16–19) too. An Amex merchant reference ("000123…", 15 digits)
 * or a store number run into a phone starts otherwise, so it's kept.
 */
export function cardPrefix(d) {
  const n = d.length, two = Number(d.slice(0, 2)), four = Number(d.slice(0, 4)), three = Number(d.slice(0, 3));
  if (n === 15) return two === 34 || two === 37;
  if (n === 14) return two === 36 || (three >= 300 && three <= 305);
  if (d[0] === '4') return n === 13 || n === 16 || n === 19;
  if (n === 16 && ((two >= 51 && two <= 55) || (four >= 2221 && four <= 2720))) return true;
  if (n >= 16 && (four === 6011 || two === 65 || (three >= 644 && three <= 649))) return true;
  return n >= 16 && four >= 3528 && four <= 3589;
}

/**
 * The Luhn check every real card number passes (D449). A store number printed beside its phone
 * ("COSTCO WHSE #0187 770-555-0142", 14 digits) or a terminal id is the right length to look like
 * a card but nine times in ten fails it, so it's kept; one that passes is still redacted.
 */
export function luhn(digits) {
  let sum = 0;
  for (let i = digits.length - 1, double = false; i >= 0; i--, double = !double) {
    let n = digits.charCodeAt(i) - 48;
    if (double) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}
