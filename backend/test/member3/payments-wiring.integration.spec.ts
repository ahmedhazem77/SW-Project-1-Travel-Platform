import { jest } from '@jest/globals';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { createMongoFixture } from './mongo-fixture';
import { HotelDependenciesModule } from '../../src/hotels/hotel-dependencies.module';
import {
  HOTEL_PAYMENTS,
  HotelDependencies,
} from '../../src/hotels/hotel-dependencies';
import { BookingPaymentsReceiver } from '../../src/payments/receivers/booking-payments.receiver';
import { Payment } from '../../src/payments/schemas/payment.schema';
import { StripeService } from '../../src/payments/stripe/stripe.service';
import { RefundsService } from '../../src/refunds/refunds.service';
import type { BookingAction } from '../../src/hotel-bookings/schemas/hotel-booking.schema';

describe('Member 3 wiring to Member 4 payments', () => {
  let db: Awaited<ReturnType<typeof createMongoFixture>>;
  const requestRefund = jest.fn<(i: unknown) => Promise<void>>();
  const action = (kind: BookingAction['kind']): BookingAction => ({
    id: 'hotel:b1:' + kind,
    kind,
    bookingId: new Types.ObjectId().toString(),
    ownerId: new Types.ObjectId().toString(),
    currency: 'USD',
    paymentId: new Types.ObjectId().toString(),
    amount: 5000,
  });
  const build = (bind: boolean): Promise<TestingModule> =>
    Test.createTestingModule({
      imports: [MongooseModule.forRoot(db.uri), HotelDependenciesModule],
      providers: bind
        ? [
            BookingPaymentsReceiver,
            { provide: getModelToken(Payment.name), useValue: {} },
            { provide: StripeService, useValue: {} },
            { provide: RefundsService, useValue: { requestRefund } },
            { provide: HOTEL_PAYMENTS, useExisting: BookingPaymentsReceiver },
          ]
        : [],
    }).compile();
  beforeAll(async () => {
    db = await createMongoFixture();
  });
  afterAll(async () => {
    await db?.close();
  });
  beforeEach(() => requestRefund.mockReset());

  it('stays fail-closed with 503 when payments are not bound', async () => {
    const m = await build(false);
    const deps = m.get(HotelDependencies);
    expect(deps.readiness().payments).toBe(false);
    await expect(deps.deliver(action('refund-request'))).rejects.toMatchObject({
      status: 503,
    });
    await m.close();
  });

  it('delivers a hotel refund request to the payments receiver with booking details', async () => {
    const m = await build(true);
    const deps = m.get(HotelDependencies);
    expect(deps.readiness().payments).toBe(true);
    const a = action('refund-request');
    await deps.deliver(a);
    expect(requestRefund).toHaveBeenCalledWith({
      paymentId: a.paymentId,
      amountMinor: 5000,
      reason: 'CANCELLATION',
      sourceActionId: a.id,
      expected: {
        bookingType: 'hotel',
        bookingId: a.bookingId,
        userId: a.ownerId,
        currency: 'USD',
      },
    });
    await m.close();
  });

  it('keeps notification actions on the unbound notifications port', async () => {
    const m = await build(true);
    await expect(
      m.get(HotelDependencies).deliver(action('cancellation-notification')),
    ).rejects.toMatchObject({ status: 503 });
    expect(requestRefund).not.toHaveBeenCalled();
    await m.close();
  });
});
