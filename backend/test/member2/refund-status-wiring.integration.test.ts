/** The production AppModule resolves RefundsService through ModuleRef (strict: false). */
import type { INestApplication } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import { AppModule } from '../../src/app.module';
import { refundStatusOf } from '../../src/refunds/refund-status';
import { Refund, RefundReason, RefundStatus } from '../../src/refunds/schemas/refund.schema';
import { startMongo } from './member2-fixture';

describe('refund status lookup in the real module graph', () => {
  let mongo: Awaited<ReturnType<typeof startMongo>>;
  let app: INestApplication;

  beforeAll(async () => {
    mongo = await startMongo();
    Object.assign(process.env, {
      MONGODB_URI: mongo.getUri('refund_status_wiring'),
      JWT_ACCESS_SECRET: 'integration-test-secret',
      COOKIE_SECURE: 'false',
      STRIPE_SECRET_KEY: 'sk_test_dummy_not_real',
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it('finds the latest refund of a booking, and none for others', async () => {
    const bookingId = new Types.ObjectId();
    const refunds = app.get<Model<Refund>>(getModelToken(Refund.name));
    await refunds.create({
      paymentId: new Types.ObjectId(),
      bookingType: 'flight',
      bookingId,
      userId: new Types.ObjectId(),
      amountMinor: 100,
      currency: 'USD',
      reason: RefundReason.CANCELLATION,
      status: RefundStatus.REFUNDED,
    });
    const ref = app.get(ModuleRef);
    expect(await refundStatusOf(ref, 'flight', String(bookingId))).toBe(RefundStatus.REFUNDED);
    expect(await refundStatusOf(ref, 'hotel', String(bookingId))).toBeUndefined();
    expect(await refundStatusOf(ref, 'flight', String(new Types.ObjectId()))).toBeUndefined();
  });
});
