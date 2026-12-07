/**
 * What a bank row that paid a card is called, once the match is verified:
 * the card it paid, told apart from the household's other cards at the same
 * bank. The bank prints one line for all of them ("BANK OF AMERICA PAYMENT"
 * for Alex's Visa and Sam's Customized Cash), so only the match knows.
 *
 *   one card at the bank            → { brand: 'Apple Card' }
 *   several, one person's           → { brand: 'Barclaycard', card: 'Galaxy' }
 *   several, more than one person's → { brand: 'Bank of America', card: 'Visa', owner: { name, nickname } }
 *
 * Parts, not words: the web joins them ("Bank of America · Visa · Alex's")
 * and masks the owner in privacy mode. Display only; the row keeps its merchant
 * and description, so search and merchant rules are unchanged. Pure: tested.
 */

import { query } from '../core/db.js';

// The name a household says for the bank's cards, where it isn't the issuer's own.
const BRAND = { 'American Express': 'Amex', Barclays: 'Barclaycard', 'Goldman Sachs Bank USA': 'Apple Card' };
// Short forms that start a nickname ("Amex BCP", "BofA Visa", "RH Gold"), stripped from the card's part.
const ALIASES = { 'American Express': ['Amex'], 'Bank of America': ['BofA', 'BoA'], Robinhood: ['RH'], Barclays: ['Barclaycard'] };

const brandOf = (issuer) => BRAND[issuer] ?? issuer;

function shortName(card) {
  const prefixes = [brandOf(card.issuer), card.issuer, ...(ALIASES[card.issuer] ?? [])].filter(Boolean);
  const strip = (s) => {
    let out = (s ?? '').trim();
    for (const p of prefixes) if (out.toLowerCase().startsWith(`${p.toLowerCase()} `)) out = out.slice(p.length + 1).trim();
    return prefixes.some((p) => p.toLowerCase() === out.toLowerCase()) ? '' : out;
  };
  return strip(card.nickname) || strip(card.name) || card.name;
}

/**
 * @param cards [{ id, issuer, name, nickname, person_id, person_name, person_nickname }] every card the household has had
 * @returns Map(card id → { brand, card?, owner? })
 */
export function cardNameParts(cards) {
  const byIssuer = new Map();
  for (const c of cards) byIssuer.set(c.issuer, [...(byIssuer.get(c.issuer) ?? []), c]);
  const out = new Map();
  // One person's card under one name is one card, however often it was reissued (a closed
  // Galaxy account and its open successor): count those once.
  const cardKey = (c) => `${c.person_id}|${shortName(c).toLowerCase()}`;
  for (const c of cards) {
    const siblings = byIssuer.get(c.issuer);
    if (new Set(siblings.map(cardKey)).size === 1) { out.set(c.id, { brand: c.name }); continue; }
    const parts = { brand: brandOf(c.issuer) };
    const short = shortName(c);
    // Two people's cards with one short name (both Zolve Credit Cards) are told apart by whose they are.
    const sameName = new Set(siblings.filter((s) => shortName(s).toLowerCase() === short.toLowerCase()).map(cardKey));
    if (sameName.size === 1) parts.card = short;
    if (new Set(siblings.map((s) => s.person_id)).size > 1) parts.owner = { name: c.person_name, nickname: c.person_nickname ?? null };
    out.set(c.id, parts);
  }
  return out;
}

/** cardNameParts for every card, from the database. */
export async function loadCardNameParts() {
  const { rows } = await query(
    `SELECT a.id, a.issuer, a.name, a.nickname, a.person_id, p.name AS person_name, p.nickname AS person_nickname
       FROM account a JOIN person p ON p.id = a.person_id
      WHERE a.account_type = 'CREDIT_CARD'`
  );
  return cardNameParts(rows);
}

const KIND = { CHECKING: 'Checking', SAVINGS: 'Savings', INVESTMENT: 'Investment' };

/**
 * The other side: what a card's payment row says paid it. The same rule for bank accounts:
 *   one account of its kind at the bank → { brand: 'SoFi Checking' }
 *   several, more than one person's    → { brand: 'Bank of America Checking', owner: { name, nickname } }
 *   several, one person's              → { brand: 'Bank of America Checking', mask: '5210' }
 * A closed account and its open successor with no number of their own count once.
 * @param accounts [{ id, issuer, account_type, mask, person_id, person_name, person_nickname }] non-card accounts
 */
export function bankNameParts(accounts) {
  const groupKey = (a) => `${a.issuer}|${a.account_type}`;
  const groups = new Map();
  for (const a of accounts) groups.set(groupKey(a), [...(groups.get(groupKey(a)) ?? []), a]);
  const out = new Map();
  for (const a of accounts) {
    const brand = `${a.issuer} ${KIND[a.account_type] ?? ''}`.trim();
    const siblings = groups.get(groupKey(a));
    const distinct = new Set(siblings.map((s) => `${s.person_id}|${s.mask ?? ''}`));
    if (siblings.length === 1 || new Set(siblings.map((s) => s.person_id)).size === 1 && distinct.size <= 1) { out.set(a.id, { brand }); continue; }
    out.set(a.id, new Set(siblings.map((s) => s.person_id)).size > 1
      ? { brand, owner: { name: a.person_name, nickname: a.person_nickname ?? null } }
      : { brand, mask: a.mask ?? null });
  }
  return out;
}

/** bankNameParts for every bank and savings account, from the database. */
export async function loadBankNameParts() {
  const { rows } = await query(
    `SELECT a.id, a.issuer, a.account_type, a.mask, a.person_id, p.name AS person_name, p.nickname AS person_nickname
       FROM account a JOIN person p ON p.id = a.person_id
      WHERE a.account_type <> 'CREDIT_CARD'`
  );
  return bankNameParts(rows);
}
