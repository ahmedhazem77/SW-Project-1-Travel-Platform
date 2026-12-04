import { UnknownElementException } from '@nestjs/core/errors/exceptions/unknown-element.exception';
import type { ModuleRef } from '@nestjs/core';
import type { BookingType } from '../payments/gateways/booking-gateway';
import { RefundsService } from './refunds.service';
import type { RefundStatus } from './schemas/refund.schema';

/**
 * PAY-03: status of the latest refund of a booking, for the booking details.
 * Looked up on first use (not injected) because the booking modules sit below
 * Payments in the module graph; without Refunds in the app there is simply no
 * refund to show.
 */
export async function refundStatusOf(
  moduleRef: ModuleRef,
  bookingType: BookingType,
  bookingId: string,
): Promise<RefundStatus | undefined> {
  let refunds: RefundsService;
  try {
    refunds = moduleRef.get(RefundsService, { strict: false });
  } catch (err) {
    // only the "Refunds is not in this app" case means no refund to show
    if (err instanceof UnknownElementException) return undefined;
    throw err;
  }
  const [latest] = await refunds.findByBooking(bookingType, bookingId);
  return latest?.status;
}
