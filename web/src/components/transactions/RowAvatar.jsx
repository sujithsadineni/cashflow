import { MerchantAvatar } from '../ui/MerchantAvatar';
import { MarkedAvatar } from '../ui/PaymentMark';
import { linkedDisplay, rowMark } from '../../lib/transactions/payment-source';

/**
 * A ledger row's logo with its payment mark (D391, D430): a matched payment shows the other
 * side's logo (the bank that paid it on the card, the card it paid on the bank; the Zelle mark
 * for a person, the card-payment glyph for cash or nothing verified), anything else the
 * merchant's own, which opens the merchant when it has one. One component for the Classic and
 * Glass tables, which each had their own copy.
 */
export function RowAvatar({ t, size = 26, onOpenMerchant }) {
  const linked = linkedDisplay(t);
  return (
    <MarkedAvatar mark={rowMark(t)}>
      {linked ? (
        <MerchantAvatar merchant={linked.logo} description={linked.zelle ? 'Zelle' : t.description} txnType="payment" amountCents={t.amount_cents} clickable={false} size={size} />
      ) : (
        <MerchantAvatar
          merchant={t.merchant}
          description={t.description}
          txnType={t.txn_type}
          amountCents={t.amount_cents}
          categoryName={t.category_name}
          categoryIconKey={t.category_icon_key}
          size={size}
          onClick={t.merchant && onOpenMerchant ? () => onOpenMerchant(t.merchant) : undefined}
          clickable={Boolean(t.merchant && onOpenMerchant)}
        />
      )}
    </MarkedAvatar>
  );
}
