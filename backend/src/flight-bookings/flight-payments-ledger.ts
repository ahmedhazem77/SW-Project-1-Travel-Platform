import { Types } from 'mongoose';

// One entry per payment that paid for a booking. A booking starts with one;
// a flight change that costs more adds another. refId is the id the payment
// was made against (the booking, or the change), which refunds must quote.
export interface PaymentPart {
  paymentId: string;
  refId: Types.ObjectId;
  amountMinor: number;
  refundedMinor: number;
}

export interface RefundShare {
  paymentId: string;
  refId: Types.ObjectId;
  amountMinor: number;
}

// Newest payments are refunded first. `parts` is returned with the shares
// already counted as refunded; `unallocated` is what no payment could cover.
export function allocateRefund(
  parts: PaymentPart[],
  amountMinor: number,
): { parts: PaymentPart[]; shares: RefundShare[]; unallocated: number } {
  const next = parts.map((p) => ({ ...p }));
  const shares: RefundShare[] = [];
  let left = amountMinor;
  for (let i = next.length - 1; i >= 0 && left > 0; i--) {
    const take = Math.min(left, next[i].amountMinor - next[i].refundedMinor);
    if (take <= 0) continue;
    next[i].refundedMinor += take;
    shares.push({ paymentId: next[i].paymentId, refId: next[i].refId, amountMinor: take });
    left -= take;
  }
  return { parts: next, shares, unallocated: left };
}

// Bookings confirmed before the ledger existed only have paymentId.
export function ledgerOf(b: {
  _id: Types.ObjectId;
  paymentId?: string;
  totalPriceMinor: number;
  payments?: PaymentPart[];
}): PaymentPart[] {
  if (b.payments?.length) {
    return b.payments.map((p) => ({ paymentId: p.paymentId, refId: p.refId, amountMinor: p.amountMinor, refundedMinor: p.refundedMinor }));
  }
  return b.paymentId ? [{ paymentId: b.paymentId, refId: b._id, amountMinor: b.totalPriceMinor, refundedMinor: 0 }] : [];
}
