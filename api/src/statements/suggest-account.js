/**
 * The account a statement looks like it belongs to (D275, D411), with the
 * database lookups the pure pickers in account-match.js need. Used when a
 * statement is read, and again for every statement still waiting once another
 * one gets its account (D500): files read together, before the account
 * existed, would otherwise never find it and offer to create it again.
 * Only ever a suggestion: a person confirms it in review.
 */
import { pickAccountForCard, pickAccountByName, pickAccountByContinuity } from './account-match.js';

/**
 * detected:  { mask, name, issuer, account_type, holder_name } read off the statement
 * statement: its summary ({ period_start, period_end, opening/closing_balance_cents }), or null
 * Returns { id, maskTied, maskTiedIds }: id null when nothing fits.
 */
export async function suggestAccount(query, detected, statement) {
  let id = null;
  let maskTied = false;
  let maskTiedIds = new Set();
  if (!detected) return { id, maskTied, maskTiedIds };

  if (detected.mask) {
    // The account's current card and every card its statements were
    // printed with: a reissue or an upgrade changes the last 4 (D275).
    const { rows: byMask } = await query(
      `SELECT a.id, a.issuer, a.name, a.mask, a.is_active,
              COALESCE(json_agg(json_build_object('mask', s.card_mask, 'product', s.product_name))
                       FILTER (WHERE s.card_mask IS NOT NULL), '[]') AS cards
         FROM account a
         LEFT JOIN statement s ON s.account_id = a.id AND s.card_mask = $1
        WHERE a.mask = $1 OR s.card_mask = $1
        GROUP BY a.id`,
      [detected.mask]
    );
    id = pickAccountForCard(byMask, detected);
    maskTied = byMask.length > 0 && id === null;
    maskTiedIds = new Set(byMask.map((a) => a.id));
  }
  // A last 4 that more than one account has had and nothing settled:
  // the name alone mustn't pick one of them (or a third) either.
  if (id === null && !maskTied && detected.name) {
    const { rows: byName } = await query(
      'SELECT id, mask, holder_name FROM account WHERE lower(name) = lower($1)',
      [detected.name]
    );
    id = pickAccountByName(byName, detected);
  }
  // Still none, or a last 4 several accounts share: the account this statement continues,
  // by the balance carried over from its previous statement (D411). A reissue, an upgrade,
  // a statement that prints no holder.
  if (id === null && statement?.period_start) {
    const { rows: candidates } = await query(
      `SELECT a.id, a.issuer, a.account_type, a.holder_name,
              COALESCE(json_agg(json_build_object('period_start', s.period_start, 'period_end', s.period_end,
                'opening_balance_cents', s.opening_balance_cents, 'closing_balance_cents', s.closing_balance_cents))
                FILTER (WHERE s.id IS NOT NULL), '[]') AS statements
         FROM account a LEFT JOIN statement s ON s.account_id = a.id
        WHERE a.is_active GROUP BY a.id`
    );
    const pool = maskTied ? candidates.filter((c) => maskTiedIds.has(c.id)) : candidates;
    id = pickAccountByContinuity(pool, {
      ...statement, issuer: detected.issuer, account_type: detected.account_type, holder: detected.holder_name,
    });
  }
  return { id, maskTied, maskTiedIds };
}

/**
 * After a statement gets its account: every other statement still waiting for
 * one, with no suggestion yet, is matched again (D500). Returns the ids given a
 * suggestion, for the caller's audit entry.
 */
export async function suggestForWaiting(query, exceptBatchId) {
  const { rows: waiting } = await query(
    `SELECT id, detected_mask, detected_account_name, detected_issuer, detected_account_type,
            detected_holder, detected_summary
       FROM import_batch
      WHERE status = 'NEEDS_ACCOUNT' AND account_id IS NULL AND suggested_account_id IS NULL
        AND id <> $1 AND (detected_mask IS NOT NULL OR detected_account_name IS NOT NULL)`,
    [exceptBatchId]
  );
  const suggested = [];
  for (const b of waiting) {
    const detected = {
      mask: b.detected_mask, name: b.detected_account_name, issuer: b.detected_issuer,
      account_type: b.detected_account_type, holder_name: b.detected_holder,
    };
    const { id } = await suggestAccount(query, detected, b.detected_summary);
    if (id == null) continue;
    await query('UPDATE import_batch SET suggested_account_id = $2 WHERE id = $1 AND suggested_account_id IS NULL', [b.id, id]);
    suggested.push({ import_batch_id: b.id, account_id: id });
  }
  return suggested;
}
