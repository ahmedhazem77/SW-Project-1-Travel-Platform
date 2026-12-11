/**
 * Member 4 - Payments & Refunds integrity tests (PAY-01, PAY-03).
 *
 * No real database or Stripe: a tiny in-memory "Mongo" (FakeModel) runs
 * each findOneAndUpdate/updateOne as ONE atomic step, exactly like MongoDB,
 * and Stripe is a set of jest mocks. Promise.all(...) is used to fire
 * requests "at the same moment" to prove the race conditions are closed.
 */
import { describe, expect, it, jest } from '@jest/globals';
import Stripe from 'stripe';
import { Types } from 'mongoose';
import { PaymentsService } from './payments.service';
import { PaymentStatus } from './schemas/payment.schema';
import {
  BookingGateway,
  BookingGatewayRegistry,
  ConfirmDisposition,
} from './gateways/booking-gateway';
import { RefundsService } from '../refunds/refunds.service';
import { StripeService } from './stripe/stripe.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RefundReason, RefundStatus } from '../refunds/schemas/refund.schema';
import { BookingPaymentsReceiver } from './receivers/booking-payments.receiver';
import type { IncomingBookingAction } from './receivers/booking-action';

// ───────────────────────── tiny in-memory Mongo ─────────────────────────

type Doc = Record<string, any>;
const tick = () => new Promise((r) => setImmediate(r));
const same = (a: unknown, b: unknown) =>
  a instanceof Date || b instanceof Date
    ? new Date(a as any).getTime() === new Date(b as any).getTime()
    : String(a) === String(b);

function evalExpr(e: any, d: Doc): any {
  if (typeof e === 'string' && e.startsWith('$')) return d[e.slice(1)];
  if (typeof e !== 'object' || e === null) return e;
  if ('$add' in e) return e.$add.reduce((s: number, x: any) => s + evalExpr(x, d), 0);
  if ('$ifNull' in e) return evalExpr(e.$ifNull[0], d) ?? evalExpr(e.$ifNull[1], d);
  if ('$lte' in e) return evalExpr(e.$lte[0], d) <= evalExpr(e.$lte[1], d);
  throw new Error('unsupported $expr');
}

function matches(d: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([k, cond]) => {
    if (k === '$or') return cond.some((f: Doc) => matches(d, f));
    if (k === '$expr') return evalExpr(cond, d);
    const v = d[k];
    if (cond && typeof cond === 'object' && !(cond instanceof Types.ObjectId) && !(cond instanceof Date)) {
      if ('$in' in cond) return cond.$in.some((x: unknown) => same(v, x));
      if ('$ne' in cond) return !same(v, cond.$ne);
      if ('$lte' in cond) return v != null && v <= cond.$lte;
      if ('$lt' in cond) return v != null && v < cond.$lt;
    }
    if (cond === null) return v == null;
    return same(v, cond);
  });
}

class Query<T> implements PromiseLike<T> {
  constructor(private run: (limit?: number) => T) {}
  private n?: number;
  limit(n: number) { this.n = n; return this; }
  sort() { return this; }
  lean() { return this; }
  select() { return this; }
  // oxlint-disable-next-line unicorn/no-thenable -- a fake mongoose query must be awaitable
  then<A, B>(ok?: (v: T) => A | PromiseLike<A>, ko?: (e: any) => B | PromiseLike<B>) {
    return tick().then(() => this.run(this.n)).then(ok, ko);
  }
}

class FakeModel {
  docs: Doc[] = [];
  constructor(private defaults: Doc, private unique: (a: Doc, b: Doc) => boolean) {}
  private wrap(d: Doc) {
    const copy: Doc = { ...d };
    copy.get = (k: string) => copy[k];
    return copy as any;
  }
  private apply(d: Doc, u: Doc) {
    for (const [k, v] of Object.entries(u.$set ?? {})) d[k] = v;
    for (const [k, v] of Object.entries(u.$inc ?? {})) d[k] = (d[k] ?? 0) + (v as number);
    d.updatedAt = new Date();
  }
  private checkUnique(d: Doc) {
    if (this.docs.some((o) => o !== d && this.unique(o, d))) {
      throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
    }
  }
  async create(data: Doc) {
    await tick();
    const d = { ...this.defaults, ...data, _id: new Types.ObjectId(), createdAt: new Date(), updatedAt: new Date() };
    this.checkUnique(d);
    this.docs.push(d);
    return this.wrap(d);
  }
  findOne(f: Doc) { return new Query(() => { const d = this.docs.find((x) => matches(x, f)); return d ? this.wrap(d) : null; }); }
  findById(id: unknown) { return this.findOne({ _id: id }); }
  find(f: Doc) { return new Query((n) => this.docs.filter((x) => matches(x, f)).slice(0, n ?? 1e9).map((d) => this.wrap(d))); }
  async findOneAndUpdate(f: Doc, u: Doc) {
    await tick();
    const d = this.docs.find((x) => matches(x, f));
    if (!d) return null;
    const before = { ...d };
    this.apply(d, u);
    try { this.checkUnique(d); } catch (e) { Object.assign(d, before); throw e; }
    return this.wrap(d);
  }
  async updateOne(f: Doc, u: Doc) {
    await tick();
    const d = this.docs.find((x) => matches(x, f));
    if (!d) return { modifiedCount: 0 };
    this.apply(d, u);
    return { modifiedCount: 1 };
  }
  get(id: unknown) { return this.docs.find((d) => same(d._id, id))!; }
}

const ACTIVE = [PaymentStatus.PENDING, PaymentStatus.SUCCEEDED, PaymentStatus.FAILED];

// ───────────────────────── test setup ─────────────────────────

const USER = new Types.ObjectId().toHexString();
const BOOKING = new Types.ObjectId().toHexString();
const AMOUNT = 50000; // $500.00

function intent(status: string, extra: Doc = {}) {
  return { id: 'pi_1', object: 'payment_intent', status, metadata: {}, ...extra } as any;
}
const cardError = () =>
  new Stripe.errors.StripeCardError({ message: 'Your card was declined.', type: 'card_error' } as any);

function setup() {
  const payments = new FakeModel(
    { status: PaymentStatus.PENDING, failureMessage: null, attempts: 1, bookingSettled: false,
      refundedMinor: 0, settleLockUntil: null, settleAttempts: 0, lastSettleError: null },
    // Same rule as the real partial UNIQUE index in payment.schema.ts
    (a, b) => same(a.bookingId, b.bookingId) && a.bookingType === b.bookingType &&
      ACTIVE.includes(a.status) && ACTIVE.includes(b.status),
  );
  const refunds = new FakeModel(
    { stripeRefundId: null, failureMessage: null },
    (a, b) => !!a.sourceActionId && a.sourceActionId === b.sourceActionId,
  );

  let refundSeq = 0;
  // Each mock has the exact type of the real method it replaces
  type S = StripeService;
  const stripe = {
    createAndConfirmPaymentIntent: jest.fn<S['createAndConfirmPaymentIntent']>(async () => intent('succeeded')),
    confirmPaymentIntent: jest.fn<S['confirmPaymentIntent']>(async () => intent('succeeded')),
    retrievePaymentIntent: jest.fn<S['retrievePaymentIntent']>(async () => intent('succeeded')),
    cancelPaymentIntent: jest.fn<S['cancelPaymentIntent']>(async () => intent('canceled')),
    findPaymentIntentByPaymentId: jest.fn<S['findPaymentIntentByPaymentId']>(async () => null),
    createRefund: jest.fn<S['createRefund']>(async (p) => ({ id: `re_${++refundSeq}`, object: 'refund', status: 'pending', amount: p.amountMinor, metadata: p.metadata }) as any),
    retrieveRefund: jest.fn<S['retrieveRefund']>(),
    constructWebhookEvent: jest.fn<S['constructWebhookEvent']>((raw) => JSON.parse(raw.toString())),
  };
  const notifications = { create: jest.fn<NotificationsService['create']>(async () => ({}) as any) };

  const confirmPayment = jest.fn<BookingGateway['confirmPayment']>(async (): Promise<ConfirmDisposition> => 'confirmed');
  const gateway: BookingGateway = {
    getPolicies: jest.fn<BookingGateway['getPolicies']>(),
    acceptPolicies: jest.fn<BookingGateway['acceptPolicies']>(),
    getPayable: jest.fn<BookingGateway['getPayable']>(async () => ({
      bookingId: BOOKING, userId: USER, amountMinor: AMOUNT, currency: 'USD',
      paymentDeadline: new Date(Date.now() + 600_000),
    })),
    confirmPayment,
  };
  const registry = new BookingGatewayRegistry();
  registry.register('flight', gateway);

  const refundsService = new RefundsService(refunds as any, payments as any, stripe as any, notifications as any);
  const service = new PaymentsService(payments as any, stripe as any, registry, refundsService, notifications as any);

  const pay = () => service.create(USER, { bookingType: 'flight', bookingId: BOOKING, paymentMethodId: 'pm_card_visa' });
  const webhook = (object: Doc, type = 'payment_intent.succeeded') =>
    service.handleWebhook(Buffer.from(JSON.stringify({ id: 'evt_1', type, data: { object } })), 'sig');
  const later = () => new Date(Date.now() + 10 * 60_000);

  return { payments, refunds, stripe, notifications, confirmPayment, gateway, service, refundsService, pay, webhook, later };
}

// A payment that Stripe already verified and the booking confirmed
async function paidPayment(t: ReturnType<typeof setup>) {
  const p = await t.pay();
  await t.webhook(intent('succeeded', { metadata: { paymentId: p.id } }));
  return p.id;
}

// ───────────────────────── PAY-01: payments ─────────────────────────

describe('Payments (PAY-01)', () => {
  it('successful payment: booking confirmed only after the webhook verifies it', async () => {
    const t = setup();
    const res = await t.pay();
    expect(res.status).toBe(PaymentStatus.PENDING);
    expect(t.confirmPayment).not.toHaveBeenCalled();

    await t.webhook(intent('succeeded', { metadata: { paymentId: res.id } }));
    const saved = t.payments.get(res.id);
    expect(saved.status).toBe(PaymentStatus.SUCCEEDED);
    expect(saved.bookingSettled).toBe(true);
    expect(t.confirmPayment).toHaveBeenCalledTimes(1);
    expect(t.confirmPayment).toHaveBeenCalledWith(expect.objectContaining({ paymentId: res.id, amountMinor: AMOUNT }));
  });

  it('failed payment: 402, status FAILED, user notified', async () => {
    const t = setup();
    t.stripe.createAndConfirmPaymentIntent.mockRejectedValueOnce(cardError());
    await expect(t.pay()).rejects.toMatchObject({ status: 402 });
    const saved = t.payments.docs[0];
    expect(saved.status).toBe(PaymentStatus.FAILED);
    expect(t.notifications.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Payment failed' }));
  });

  it('retry after failure succeeds and reuses the same PaymentIntent', async () => {
    const t = setup();
    t.stripe.createAndConfirmPaymentIntent.mockRejectedValueOnce(
      Object.assign(cardError(), { payment_intent: { id: 'pi_1' } }),
    );
    await expect(t.pay()).rejects.toMatchObject({ status: 402 });
    const id = String(t.payments.docs[0]._id);

    const res = await t.service.retry(USER, id, { paymentMethodId: 'pm_card_visa' });
    expect(res.status).toBe(PaymentStatus.PENDING);
    expect(res.attempts).toBe(2);
    expect(t.stripe.confirmPaymentIntent).toHaveBeenCalledWith('pi_1', 'pm_card_visa', `payment-${id}-2`);
  });

  it('two retries at the same moment -> only ONE reaches Stripe (no double charge)', async () => {
    const t = setup();
    t.stripe.createAndConfirmPaymentIntent.mockRejectedValueOnce(cardError());
    await expect(t.pay()).rejects.toBeDefined();
    const id = String(t.payments.docs[0]._id);

    const results = await Promise.allSettled([
      t.service.retry(USER, id, { paymentMethodId: 'pm_card_visa' }),
      t.service.retry(USER, id, { paymentMethodId: 'pm_card_visa' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { status: 409 } });
    expect(t.stripe.createAndConfirmPaymentIntent).toHaveBeenCalledTimes(2); // 1st try + ONE retry
  });

  it('two payments for the same booking at the same moment -> one 409', async () => {
    const t = setup();
    const results = await Promise.allSettled([t.pay(), t.pay()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { status: 409 } });
    expect(t.stripe.createAndConfirmPaymentIntent).toHaveBeenCalledTimes(1);
  });

  it('duplicate webhooks (one after another AND at the same moment) confirm the booking once', async () => {
    const t = setup();
    const p = await t.pay();
    const event = intent('succeeded', { metadata: { paymentId: p.id } });
    await Promise.all([t.webhook(event), t.webhook(event)]);
    await t.webhook(event);
    expect(t.confirmPayment).toHaveBeenCalledTimes(1);
  });

  it('a late "failed" event can never undo a success', async () => {
    const t = setup();
    const id = await paidPayment(t);
    t.stripe.retrievePaymentIntent.mockResolvedValueOnce(intent('requires_payment_method'));
    await t.webhook(intent('requires_payment_method'), 'payment_intent.payment_failed');
    expect(t.payments.get(id).status).toBe(PaymentStatus.SUCCEEDED);
  });

  it('paid after the hold expired -> full automatic refund', async () => {
    const t = setup();
    t.confirmPayment.mockResolvedValueOnce('late-payment-requires-compensation');
    const id = await paidPayment(t);
    expect(t.stripe.createRefund).toHaveBeenCalledWith(expect.objectContaining({ amountMinor: AMOUNT }));
    expect(t.refunds.docs[0]).toMatchObject({ reason: RefundReason.LATE_PAYMENT, sourceActionId: `late:${id}` });
  });
});

// ───────────────────────── webhook recovery ─────────────────────────

describe('Webhook recovery', () => {
  it('booking module down -> webhook answers 503 (Stripe retries) and the background job settles it', async () => {
    const t = setup();
    const p = await t.pay();
    t.confirmPayment.mockRejectedValueOnce(new Error('flight module unavailable'));

    await expect(t.webhook(intent('succeeded', { metadata: { paymentId: p.id } }))).rejects.toMatchObject({ status: 503 });
    expect(t.payments.get(p.id)).toMatchObject({ status: PaymentStatus.SUCCEEDED, bookingSettled: false, settleAttempts: 1, settleLockUntil: null });

    // No user action: the background job finishes it
    await t.service.reconcileStuckPayments(t.later());
    expect(t.payments.get(p.id)).toMatchObject({ bookingSettled: true, lastSettleError: null });
    expect(t.confirmPayment).toHaveBeenCalledTimes(2);
  });

  it('webhook never arrives -> background job asks Stripe and confirms the booking', async () => {
    const t = setup();
    const p = await t.pay();
    await t.service.reconcileStuckPayments(t.later());
    expect(t.payments.get(p.id)).toMatchObject({ status: PaymentStatus.SUCCEEDED, bookingSettled: true });
  });

  it('Stripe unreachable during payment -> stays PENDING (no double charge), job finds the intent later', async () => {
    const t = setup();
    t.stripe.createAndConfirmPaymentIntent.mockRejectedValueOnce(new Error('ECONNRESET'));
    await expect(t.pay()).rejects.toMatchObject({ status: 502 });
    const id = String(t.payments.docs[0]._id);
    expect(t.payments.get(id).status).toBe(PaymentStatus.PENDING);

    t.stripe.findPaymentIntentByPaymentId.mockResolvedValueOnce(intent('succeeded', { id: 'pi_9' }));
    await t.service.reconcileStuckPayments(t.later());
    expect(t.payments.get(id)).toMatchObject({ status: PaymentStatus.SUCCEEDED, stripePaymentIntentId: 'pi_9', bookingSettled: true });
  });

  it('rejects webhooks without a valid Stripe signature', async () => {
    const t = setup();
    t.stripe.constructWebhookEvent.mockImplementationOnce(() => { throw new Error('bad sig'); });
    await expect(t.service.handleWebhook(Buffer.from('{}'), 'fake')).rejects.toMatchObject({ status: 400 });
    await expect(t.service.handleWebhook(Buffer.from('{}'), undefined)).rejects.toMatchObject({ status: 400 });
    await expect(t.service.handleWebhook(undefined, 'sig')).rejects.toMatchObject({ status: 400 });
  });
});

// ───────────────────────── PAY-03: refunds ─────────────────────────

describe('Refunds (PAY-03)', () => {
  const refund = (t: ReturnType<typeof setup>, paymentId: string, amountMinor: number, actionId: string) =>
    t.refundsService.requestRefund({ paymentId, amountMinor, reason: RefundReason.CANCELLATION, sourceActionId: actionId });

  it('partial refunds add up, and can never go above the amount paid', async () => {
    const t = setup();
    const id = await paidPayment(t);
    await refund(t, id, 15000, 'a1');
    await refund(t, id, 25000, 'a2');
    await expect(refund(t, id, 15000, 'a3')).rejects.toMatchObject({ status: 409 });
    expect(t.payments.get(id).refundedMinor).toBe(40000);
    expect(t.stripe.createRefund).toHaveBeenCalledTimes(2);
  });

  it('two different refunds at the same moment -> never more than paid', async () => {
    const t = setup();
    const id = await paidPayment(t);
    const results = await Promise.allSettled([refund(t, id, 30000, 'b1'), refund(t, id, 30000, 'b2')]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(t.payments.get(id).refundedMinor).toBe(30000);
    expect(t.stripe.createRefund).toHaveBeenCalledTimes(1);
  });

  it('the same refund request twice at the same moment -> refunded once', async () => {
    const t = setup();
    const id = await paidPayment(t);
    const [r1, r2] = await Promise.all([refund(t, id, 20000, 'same'), refund(t, id, 20000, 'same')]);
    expect(String(r1._id)).toBe(String(r2._id));
    expect(t.refunds.docs).toHaveLength(1);
    expect(t.payments.get(id).refundedMinor).toBe(20000);
    expect(t.stripe.createRefund).toHaveBeenCalledTimes(1);
  });

  it('Stripe rejects a refund -> FAILED and the reserved amount is released', async () => {
    const t = setup();
    const id = await paidPayment(t);
    t.stripe.createRefund.mockRejectedValueOnce(
      new Stripe.errors.StripeInvalidRequestError({ message: 'Amount too large', statusCode: 400 } as any),
    );
    const r = await refund(t, id, AMOUNT, 'c1');
    expect(r.status).toBe(RefundStatus.FAILED);
    expect(t.payments.get(id).refundedMinor).toBe(0);
    await refund(t, id, AMOUNT, 'c2'); // can be refunded again
    expect(t.payments.get(id).refundedMinor).toBe(AMOUNT);
  });

  it('Stripe down during refund -> stays PENDING, job resends with the SAME idempotency key', async () => {
    const t = setup();
    const id = await paidPayment(t);
    t.stripe.createRefund.mockRejectedValueOnce(new Error('ECONNRESET'));
    const r = await refund(t, id, 10000, 'd1');
    expect(r.status).toBe(RefundStatus.PENDING);
    expect(t.payments.get(id).refundedMinor).toBe(10000); // still reserved

    await t.refundsService.reconcilePendingRefunds(t.later());
    const keys = t.stripe.createRefund.mock.calls.map((c) => c[0].idempotencyKey);
    expect(keys).toEqual([`refund-${String(r._id)}`, `refund-${String(r._id)}`]);
    expect(t.refunds.get(r._id).stripeRefundId).toBeTruthy();
  });

  it('refund webhooks: PENDING -> REFUNDED once, duplicates ignored', async () => {
    const t = setup();
    const id = await paidPayment(t);
    const r = await refund(t, id, 10000, 'e1');
    const event = { id: r.stripeRefundId, object: 'refund', status: 'succeeded', metadata: {} };
    t.notifications.create.mockClear();

    await t.webhook(event, 'refund.updated');
    await t.webhook(event, 'refund.updated');
    expect(t.refunds.get(r._id).status).toBe(RefundStatus.REFUNDED);
    expect(t.notifications.create).toHaveBeenCalledTimes(1);
  });

  it('only a successful payment can be refunded', async () => {
    const t = setup();
    t.stripe.createAndConfirmPaymentIntent.mockRejectedValueOnce(
      Object.assign(cardError(), { payment_intent: { id: 'pi_1' } }),
    );
    await expect(t.pay()).rejects.toBeDefined();
    await expect(refund(t, String(t.payments.docs[0]._id), 100, 'f1')).rejects.toMatchObject({ status: 409 });
  });
});

// ──────────────── refund-request actions from bookings ────────────────

describe('Refund actions from Members 2/3 (PAY-03)', () => {
  // A flight cancellation action, exactly as Member 2 sends it
  const action = (paymentId: string, extra: Partial<IncomingBookingAction> = {}): IncomingBookingAction => ({
    id: `flight:${BOOKING}:refund-request`,
    kind: 'refund-request',
    bookingId: BOOKING,
    userId: USER,
    paymentId,
    amountMinor: 20000,
    currency: 'usd',
    ...extra,
  });
  const receiverFor = (t: ReturnType<typeof setup>) =>
    new BookingPaymentsReceiver(t.payments as any, t.stripe as any, t.refundsService);

  it('a matching refund request is refunded through Stripe', async () => {
    const t = setup();
    const id = await paidPayment(t);
    await receiverFor(t).deliver(action(id));
    expect(t.refunds.docs).toHaveLength(1);
    expect(t.refunds.docs[0]).toMatchObject({ amountMinor: 20000, sourceActionId: `flight:${BOOKING}:refund-request` });
    expect(t.payments.get(id).refundedMinor).toBe(20000);
    expect(t.stripe.createRefund).toHaveBeenCalledTimes(1);
  });

  it('wrong booking, owner or booking type -> rejected before any money moves', async () => {
    const t = setup();
    const id = await paidPayment(t);
    const other = new Types.ObjectId().toHexString();
    await expect(receiverFor(t).deliver(action(id, { bookingId: other }))).rejects.toMatchObject({ status: 409 });
    await expect(receiverFor(t).deliver(action(id, { userId: other }))).rejects.toMatchObject({ status: 409 });
    await expect(
      receiverFor(t).deliver(action(id, { id: `hotel:${BOOKING}:refund-request`, userId: undefined, ownerId: USER })),
    ).rejects.toMatchObject({ status: 409 });
    expect(t.refunds.docs).toHaveLength(0);
    expect(t.payments.get(id).refundedMinor).toBe(0);
    expect(t.stripe.createRefund).not.toHaveBeenCalled();
  });

  it('wrong currency or missing details -> rejected, Stripe never called', async () => {
    const t = setup();
    const id = await paidPayment(t);
    await expect(receiverFor(t).deliver(action(id, { currency: 'EUR' }))).rejects.toMatchObject({ status: 409 });
    await expect(receiverFor(t).deliver(action(id, { currency: undefined }))).rejects.toMatchObject({ status: 400 });
    await expect(receiverFor(t).deliver(action(id, { userId: undefined }))).rejects.toMatchObject({ status: 400 });
    expect(t.refunds.docs).toHaveLength(0);
    expect(t.payments.get(id).refundedMinor).toBe(0);
    expect(t.stripe.createRefund).not.toHaveBeenCalled();
  });

  it('the same action delivered again -> refunded once; a changed repeat is rejected', async () => {
    const t = setup();
    const id = await paidPayment(t);
    await receiverFor(t).deliver(action(id));
    await receiverFor(t).deliver(action(id)); // normal resend
    await Promise.all([receiverFor(t).deliver(action(id)), receiverFor(t).deliver(action(id))]);
    await expect(receiverFor(t).deliver(action(id, { amountMinor: 30000 }))).rejects.toMatchObject({ status: 409 });
    expect(t.refunds.docs).toHaveLength(1);
    expect(t.payments.get(id).refundedMinor).toBe(20000);
    expect(t.stripe.createRefund).toHaveBeenCalledTimes(1);
  });
});

// Expiry actions must remain retryable until cancellation or refund is durable.
describe('Payment expiry recovery (PAY-01, PAY-03)', () => {
  const action: IncomingBookingAction = {
    id: `flight:${BOOKING}:expiry-intent-cancellation`,
    kind: 'expiry-intent-cancellation',
    bookingId: BOOKING,
    userId: USER,
  };
  const receiverFor = (t: ReturnType<typeof setup>) =>
    new BookingPaymentsReceiver(t.payments as any, t.stripe as any, t.refundsService);

  it('does not acknowledge an expiry action while the intent is still processing', async () => {
    const t = setup();
    const p = await t.pay();
    const receiver = receiverFor(t);
    t.stripe.retrievePaymentIntent.mockResolvedValue(intent('processing'));
    t.stripe.cancelPaymentIntent.mockRejectedValueOnce(new Error('Cannot cancel yet'));
    await expect(receiver.deliver(action)).rejects.toMatchObject({ status: 503 });
    expect(t.payments.get(p.id).status).toBe(PaymentStatus.PENDING);

    await receiver.deliver(action);
    expect(t.payments.get(p.id).status).toBe(PaymentStatus.CANCELLED);
  });

  it('retries compensation when recording a late-payment refund fails', async () => {
    const t = setup();
    const p = await t.pay();
    const receiver = receiverFor(t);
    const refund = jest.spyOn(t.refundsService, 'requestRefund');
    refund.mockRejectedValueOnce(new Error('Database temporarily unavailable'));

    await expect(receiver.deliver(action)).rejects.toThrow('Database temporarily unavailable');
    expect(t.payments.get(p.id).status).toBe(PaymentStatus.SUCCEEDED);
    expect(t.payments.get(p.id).bookingSettled).toBe(false);
    expect(t.refunds.docs).toHaveLength(0);

    await receiver.deliver(action);
    expect(t.payments.get(p.id).bookingSettled).toBe(true);
    expect(t.refunds.docs).toHaveLength(1);
    expect(t.refunds.docs[0]).toMatchObject({ amountMinor: AMOUNT, reason: RefundReason.LATE_PAYMENT });
    await receiver.deliver(action);
    expect(t.stripe.createRefund).toHaveBeenCalledTimes(1);
  });
});
