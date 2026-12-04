/**
 * integ/flights-payments: flight booking actions reach Member 4's real receivers.
 *
 * Real: the production AppModule with its FLIGHT_PAYMENTS / FLIGHT_NOTIFICATIONS /
 * FLIGHT_IDENTITY bindings, Member 4's receivers (BookingPaymentsReceiver,
 * BookingNotificationsReceiver, RefundsService, NotificationsService), and real moderator
 * assignment records, on an isolated in-memory MongoDB.
 * Stubbed: Stripe I/O only (StripeService). No real key is used and nothing is charged
 * or refunded. Actions are delivered by calling FlightActionsService.deliverPending(), the
 * same method the worker calls (the worker itself is off when NODE_ENV=test).
 */
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { ModeratorAssignmentsService } from '../../src/admin/moderator-assignments.service';
import { AppModule } from '../../src/app.module';
import { ProviderType } from '../../src/enums/provider-type.enum';
import { AirlinesService } from '../../src/airlines/airlines.service';
import { FlightActionsService, MAX_ATTEMPTS } from '../../src/flight-bookings/flight-actions.service';
import { FlightBookingsService } from '../../src/flight-bookings/flight-bookings.service';
import { FlightHoldsService } from '../../src/flight-bookings/flight-holds.service';
import { FlightBooking } from '../../src/flight-bookings/schemas/flight-booking.schema';
import { FLIGHT_NOTIFICATIONS, FLIGHT_PAYMENTS } from '../../src/flights/flight-dependencies';
import type { FlightActor } from '../../src/flights/flight-dependencies';
import { FlightsService } from '../../src/flights/flights.service';
import { Airport } from '../../src/reference/schemas/airport.schema';
import { CabinClass, Flight } from '../../src/flights/schemas/flight.schema';
import type { FlightDocument } from '../../src/flights/schemas/flight.schema';
import { formatLocalIso } from '../../src/flights/time';
import { BookingNotificationsReceiver } from '../../src/notifications/receivers/booking-notifications.receiver';
import { Notification, NotificationType } from '../../src/notifications/schemas/notification.schema';
import { BookingPaymentsReceiver } from '../../src/payments/receivers/booking-payments.receiver';
import { Payment, PaymentStatus } from '../../src/payments/schemas/payment.schema';
import { StripeService } from '../../src/payments/stripe/stripe.service';
import { Refund, RefundStatus } from '../../src/refunds/schemas/refund.schema';
import { startMongo } from './member2-fixture';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('Flight actions reach Member 4 receivers (real bindings, in-memory MongoDB)', () => {
  let mongo: Awaited<ReturnType<typeof startMongo>>;
  let moduleRef: TestingModule;

  let assignments: ModeratorAssignmentsService;
  let airlines: AirlinesService;
  let flights: FlightsService;
  let holds: FlightHoldsService;
  let bookings: FlightBookingsService;
  let actions: FlightActionsService;
  let bookingModel: Model<FlightBooking>;
  let flightModel: Model<Flight>;
  let paymentModel: Model<Payment>;
  let refundModel: Model<Refund>;
  let notificationModel: Model<Notification>;

  // The only stub: Stripe network calls.
  const stripeCalls = { refunds: [] as { paymentIntentId: string; amountMinor: number }[], cancelled: [] as string[] };
  let failNextIntentLookup = false;
  const stripeStub = {
    createRefund: async (p: { paymentIntentId: string; amountMinor: number }) => {
      stripeCalls.refunds.push({ paymentIntentId: p.paymentIntentId, amountMinor: p.amountMinor });
      return { id: `re_test_${stripeCalls.refunds.length}`, status: 'succeeded' };
    },
    retrievePaymentIntent: async (id: string) => {
      if (failNextIntentLookup) {
        failNextIntentLookup = false;
        throw new Error('Stripe unreachable');
      }
      return { id, status: 'requires_payment_method' };
    },
    cancelPaymentIntent: async (id: string) => {
      stripeCalls.cancelled.push(id);
      return { id, status: 'canceled' };
    },
  };

  let airlineId: string;
  let moderator: FlightActor;
  let airlineSeq = 0;
  let flightSeq = 100;
  let keySeq = 0;

  beforeAll(async () => {
    mongo = await startMongo();
    Object.assign(process.env, {
      MONGODB_URI: mongo.getUri('flight_payments'),
      JWT_ACCESS_SECRET: 'integration-test-secret',
      STRIPE_SECRET_KEY: 'sk_test_dummy_not_real', // StripeService reads it with getOrThrow; Stripe is stubbed below
    });
    moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StripeService)
      .useValue(stripeStub)
      .compile();
    await moduleRef.init();

    const any = { strict: false } as const;
    assignments = moduleRef.get(ModeratorAssignmentsService, any);
    airlines = moduleRef.get(AirlinesService, any);
    flights = moduleRef.get(FlightsService, any);
    holds = moduleRef.get(FlightHoldsService, any);
    bookings = moduleRef.get(FlightBookingsService, any);
    actions = moduleRef.get(FlightActionsService, any);
    bookingModel = moduleRef.get(getModelToken(FlightBooking.name), any);
    flightModel = moduleRef.get(getModelToken(Flight.name), any);
    paymentModel = moduleRef.get(getModelToken(Payment.name), any);
    refundModel = moduleRef.get(getModelToken(Refund.name), any);
    notificationModel = moduleRef.get(getModelToken(Notification.name), any);
    await moduleRef.get<Model<Airport>>(getModelToken(Airport.name), any).create([
      { iataCode: 'CAI', name: 'Cairo International', city: 'Cairo', country: 'Egypt', timezone: 'Africa/Cairo' },
      { iataCode: 'LHR', name: 'Heathrow', city: 'London', country: 'United Kingdom', timezone: 'Europe/London' },
    ]);
  });

  afterAll(async () => {
    await moduleRef?.close();
    await mongo?.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      bookingModel.deleteMany({}),
      flightModel.deleteMany({}),
      paymentModel.deleteMany({}),
      refundModel.deleteMany({}),
      notificationModel.deleteMany({}),
    ]);
    stripeCalls.refunds = [];
    stripeCalls.cancelled = [];
    failNextIntentLookup = false;
    airlineSeq++;
    const airline = await airlines.create({ name: `Pay Air ${airlineSeq}`, code: `P${airlineSeq}` });
    airlineId = String(airline._id);
    moderator = { userId: new Types.ObjectId(), role: 'airline_moderator' };
    await assignments.create(String(moderator.userId), ProviderType.AIRLINE, airlineId); // real assignment record
    await airlines.putCancellationPolicy(
      airlineId,
      { tiers: [{ daysBeforeDeparture: 14, refundPercent: 90 }, { daysBeforeDeparture: 3, refundPercent: 50 }] },
      moderator,
    );
    await airlines.putBaggagePolicy(airlineId, { extraBagPriceMinor: 5000, maxExtraBags: 2 }, moderator);
  });

  // ----------------------------------------------------------- helpers

  const traveler = (): FlightActor => ({ userId: new Types.ObjectId(), role: 'traveler' });
  const adult = () => ({ fullName: 'Sara Hassan', dateOfBirth: new Date('1995-04-12'), documentNumber: 'A12345678' });

  async function newFlight(from = 'CAI', to = 'LHR', daysAhead = 20): Promise<FlightDocument> {
    const tz = (code: string) => (code === 'CAI' ? 'Africa/Cairo' : 'Europe/London');
    const dep = new Date(Math.ceil((Date.now() + daysAhead * DAY) / HOUR) * HOUR);
    const created = await flights.create(
      {
        airlineId,
        flightNumber: `PA${++flightSeq}`,
        origin: from,
        destination: to,
        departureLocal: formatLocalIso(dep, tz(from)).slice(0, 16),
        arrivalLocal: formatLocalIso(new Date(dep.getTime() + 5 * HOUR), tz(to)).slice(0, 16),
      },
      moderator,
    );
    return flights.addCabin(
      String(created._id),
      { cabinClass: CabinClass.ECONOMY, seats: 5, priceMinor: 25000, freeBags: 1, maxBagKg: 23 },
      moderator,
    );
  }

  async function pendingBooking(flightIds: string[], user = traveler()) {
    const hold = await holds.createHold(
      {
        legs: flightIds.map((flightId) => ({ flightId, cabinClass: CabinClass.ECONOMY })),
        passengers: { adults: 1, children: 0, infants: 0 },
        idempotencyKey: `pay-key-${++keySeq}-${Date.now()}`,
      },
      user,
    );
    const booking = await bookings.createBooking({ holdId: String(hold._id), passengers: [adult()] }, user);
    return { user, booking };
  }

  // A pending payment the way Member 4 stores it before the hold ends.
  async function openPayment(booking: { _id: unknown; totalPriceMinor: number; currency: string }, user: FlightActor) {
    return paymentModel.create({
      bookingType: 'flight',
      bookingId: booking._id as Types.ObjectId,
      userId: user.userId,
      amountMinor: booking.totalPriceMinor,
      currency: booking.currency,
      stripePaymentIntentId: `pi_open_${new Types.ObjectId().toHexString()}`,
      status: PaymentStatus.PENDING,
    });
  }

  // A confirmed booking whose paymentId is a real Payment record of that booking.
  async function paidBooking(flightIds: string[], user = traveler()) {
    const { booking } = await pendingBooking(flightIds, user);
    await bookings.acceptPolicies(String(booking._id), user.userId);
    const payment = await paymentModel.create({
      bookingType: 'flight',
      bookingId: booking._id,
      userId: user.userId,
      amountMinor: booking.totalPriceMinor,
      currency: booking.currency,
      stripePaymentIntentId: `pi_paid_${new Types.ObjectId().toHexString()}`,
      status: PaymentStatus.SUCCEEDED,
    });
    const res = await bookings.confirmPayment({
      bookingId: String(booking._id),
      ownerId: user.userId,
      paymentId: String(payment._id),
      amountMinor: booking.totalPriceMinor,
      currency: booking.currency,
    });
    expect(res.disposition).toBe('confirmed');
    return { user, booking: res.booking, payment };
  }

  const saved = (id: unknown) => bookingModel.findById(id).then((b) => b!);
  const actionOf = async (id: unknown, kind: string) => (await saved(id)).actions.find((a) => a.kind === kind)!;
  const resetToPending = (id: unknown, kind: string) =>
    bookingModel.updateOne({ _id: id, 'actions.kind': kind }, { $set: { 'actions.$.status': 'pending' } });
  const notificationsFor = (key: string) => notificationModel.find({ sourceKey: key });

  // ----------------------------------------------------------- the wiring itself

  it('the flight tokens resolve to the one existing receiver of each kind (no second instance)', () => {
    const any = { strict: false } as const;
    expect(moduleRef.get(FLIGHT_PAYMENTS, any)).toBe(moduleRef.get(BookingPaymentsReceiver, any));
    expect(moduleRef.get(FLIGHT_NOTIFICATIONS, any)).toBe(moduleRef.get(BookingNotificationsReceiver, any));
  });

  // ----------------------------------------------------------- notifications

  it('confirmation reaches the notifications receiver once, with booking id, owner and reference', async () => {
    const flight = await newFlight();
    const { user, booking } = await paidBooking([String(flight._id)]);
    expect(await actions.deliverPending()).toBe(1);

    const rows = await notificationsFor(`flight:${booking._id}:confirmation-notification`);
    expect(rows).toHaveLength(1);
    expect(rows[0].userId.equals(user.userId)).toBe(true);
    expect(rows[0].type).toBe(NotificationType.BOOKING_CONFIRMED);
    expect(rows[0].data).toMatchObject({ bookingType: 'flight', bookingId: String(booking._id), reference: booking.bookingReference });
    expect((await actionOf(booking._id, 'confirmation-notification')).status).toBe('delivered');
  });

  it('a repeated delivery of a notification action does not create a second notification', async () => {
    const flight = await newFlight();
    const { booking } = await paidBooking([String(flight._id)]);
    await actions.deliverPending();
    await resetToPending(booking._id, 'confirmation-notification'); // the receiver saw it, the ack was lost
    await actions.deliverPending();
    await resetToPending(booking._id, 'confirmation-notification');
    await actions.deliverPending();
    expect(await notificationModel.countDocuments({ sourceKey: `flight:${booking._id}:confirmation-notification` })).toBe(1);
  });

  it('cancelling a confirmed booking: the state change commits first, the cancellation notice and validated refund are delivered', async () => {
    const flight = await newFlight();
    const { user, booking, payment } = await paidBooking([String(flight._id)]);
    await actions.deliverPending(); // confirmation

    const cancelled = await bookings.cancelByUser(String(booking._id), user);
    expect(cancelled.status).toBe('cancelled'); // the request did not wait for or depend on delivery
    expect(cancelled.cancellation).toMatchObject({ refundPercent: 90, refundAmountMinor: 22500 });

    // What was persisted for Payments, derived from this booking:
    const refund = await actionOf(booking._id, 'refund-request');
    expect(refund).toMatchObject({
      id: `flight:${booking._id}:refund-request`,
      paymentId: String(payment._id),
      amountMinor: 22500,
      currency: booking.currency,
      status: 'pending',
    });
    expect(Number.isInteger(refund.amountMinor)).toBe(true);
    expect(String(payment.bookingId)).toBe(String(booking._id));
    expect(String(payment.userId)).toBe(String(user.userId));

    await actions.deliverPending();
    expect(await notificationsFor(`flight:${booking._id}:cancellation-notification`)).toHaveLength(1);

    const after = await actionOf(booking._id, 'refund-request');
    expect(after.status).toBe('delivered');

    const refunds = await refundModel.find({});
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({
      amountMinor: 22500,
      currency: booking.currency,
      status: RefundStatus.REFUNDED,
    });
    expect(String(refunds[0].bookingId)).toBe(String(booking._id));
    expect(String(refunds[0].userId)).toBe(String(user.userId));
    expect(String(refunds[0].paymentId)).toBe(String(payment._id));

    // Simulate a lost acknowledgement and repeated delivery.
    await resetToPending(booking._id, 'refund-request');
    await actions.deliverPending();

    expect((await actionOf(booking._id, 'refund-request')).status)
      .toBe('delivered');
    expect(await refundModel.countDocuments({})).toBe(1);
    expect(stripeCalls.refunds).toEqual([
      {
        paymentIntentId: payment.stripePaymentIntentId,
        amountMinor: 22500,
      },
    ]);
    expect((await saved(booking._id)).status).toBe('cancelled');
  });

  it('a schedule change notifies the confirmed passenger once per revision', async () => {
    const flight = await newFlight();
    const { booking } = await paidBooking([String(flight._id)]);
    const first = await flights.updateTimes(
      String(flight._id),
      { departureLocal: formatLocalIso(new Date(flight.departureUtc.getTime() + HOUR), 'Africa/Cairo').slice(0, 16) },
      moderator,
    );
    await actions.deliverPending();
    await flights.updateTimes(
      String(flight._id),
      { departureLocal: formatLocalIso(new Date(first.departureUtc.getTime() + HOUR), 'Africa/Cairo').slice(0, 16) },
      moderator,
    );
    await actions.deliverPending();

    const rows = await notificationModel.find({ type: NotificationType.FLIGHT_SCHEDULE_CHANGED });
    expect(rows).toHaveLength(2); // two distinct changes, two notifications
    expect(new Set(rows.map((r) => r.sourceKey)).size).toBe(2);
    expect(rows.every((r) => String(r.data?.bookingId) === String(booking._id))).toBe(true);
  });

  it('a round trip whose two flights both change gets one notification per flight', async () => {
    const out = await newFlight('CAI', 'LHR');
    const back = await newFlight('LHR', 'CAI', 25);
    const { booking } = await paidBooking([String(out._id), String(back._id)]);
    for (const [flight, tz] of [[out, 'Africa/Cairo'], [back, 'Europe/London']] as const) {
      await flights.updateTimes(
        String(flight._id),
        { departureLocal: formatLocalIso(new Date(flight.departureUtc.getTime() + HOUR), tz).slice(0, 16) },
        moderator,
      );
    }
    await actions.deliverPending();
    const notices = (await saved(booking._id)).actions.filter((a) => a.kind === 'schedule-change-notification');
    expect(notices).toHaveLength(2);
    expect(notices.every((a) => a.status === 'delivered')).toBe(true);
    expect(await notificationModel.countDocuments({ type: NotificationType.FLIGHT_SCHEDULE_CHANGED })).toBe(2);
  });

  // ----------------------------------------------------------- expiry

  it('expiry reaches both receivers: the open payment is cancelled at Stripe and the user is told, once', async () => {
    const flight = await newFlight();
    const { user, booking } = await pendingBooking([String(flight._id)]);
    const payment = await openPayment(booking, user);

    expect(await bookings.expireBooking(booking._id, 'test')).toBe(true);
    expect(await actions.deliverPending()).toBe(2);

    expect((await paymentModel.findById(payment._id))!.status).toBe(PaymentStatus.CANCELLED);
    expect(stripeCalls.cancelled).toEqual([payment.stripePaymentIntentId]);
    const notes = await notificationsFor(`flight:${booking._id}:expiry-notification`);
    expect(notes).toHaveLength(1);
    expect(notes[0].userId.equals(user.userId)).toBe(true);
    expect(notes[0].type).toBe(NotificationType.BOOKING_EXPIRED);
    expect((await saved(booking._id)).actions.every((a) => a.status === 'delivered')).toBe(true);

    // The same two actions delivered again change nothing and call Stripe no more.
    await resetToPending(booking._id, 'expiry-intent-cancellation');
    await resetToPending(booking._id, 'expiry-notification');
    await actions.deliverPending();
    expect(stripeCalls.cancelled).toHaveLength(1);
    expect(await notificationModel.countDocuments({ sourceKey: `flight:${booking._id}:expiry-notification` })).toBe(1);
  });

  it('cancelling an unpaid booking sends the intent cancellation to the payments receiver', async () => {
    const flight = await newFlight();
    const { user, booking } = await pendingBooking([String(flight._id)]);
    const payment = await openPayment(booking, user);
    await bookings.cancelByUser(String(booking._id), user);
    await actions.deliverPending();
    expect((await paymentModel.findById(payment._id))!.status).toBe(PaymentStatus.CANCELLED);
    expect(stripeCalls.cancelled).toEqual([payment.stripePaymentIntentId]);
  });

  it('completed refund requests do not crowd out later actions', async () => {
    const flight = await newFlight();
    const cancelled: { _id: unknown }[] = [];
    for (let i = 0; i < 3; i++) {
      const { user, booking } = await paidBooking([String(flight._id)]);
      await bookings.cancelByUser(String(booking._id), user);
      cancelled.push(booking);
    }
    await actions.deliverPending();
    expect(await refundModel.countDocuments({})).toBe(3);
    expect(stripeCalls.refunds).toHaveLength(3);
    const { booking: later } = await paidBooking([String(flight._id)]); // its confirmation is pending
    expect(await actions.deliverPending(1)).toBe(1); // completed bookings must not occupy the pending queue
    expect((await actionOf(later._id, 'confirmation-notification')).status).toBe('delivered');
    expect(cancelled).toHaveLength(3);
  });

  it('a failed delivery stays pending, does not undo the booking, and succeeds on the next run', async () => {
    const flight = await newFlight();
    const { user, booking } = await pendingBooking([String(flight._id)]);
    const payment = await openPayment(booking, user);
    await bookings.expireBooking(booking._id, 'test');

    failNextIntentLookup = true; // Stripe is unreachable once
    await actions.deliverPending();
    const failed = await actionOf(booking._id, 'expiry-intent-cancellation');
    expect(failed).toMatchObject({ status: 'pending', attempts: 1 });
    expect((await saved(booking._id)).status).toBe('expired'); // the state change is not rolled back
    expect((await paymentModel.findById(payment._id))!.status).toBe(PaymentStatus.PENDING);
    expect((await actionOf(booking._id, 'expiry-notification')).status).toBe('delivered'); // independent action

    expect((await actionOf(booking._id, 'expiry-intent-cancellation')).nextAttemptAt).toBeDefined();
    await actions.deliverPending(); // still backing off: not tried yet
    expect((await actionOf(booking._id, 'expiry-intent-cancellation')).attempts).toBe(1);
    await actions.deliverPending(50, new Date(Date.now() + 2 * 60_000));
    expect((await actionOf(booking._id, 'expiry-intent-cancellation')).status).toBe('delivered');
    expect((await paymentModel.findById(payment._id))!.status).toBe(PaymentStatus.CANCELLED);
    expect(stripeCalls.cancelled).toHaveLength(1);
  });

  it('an action that failed too often is not tried again, so it cannot starve the others', async () => {
    const flight = await newFlight();
    const { booking } = await pendingBooking([String(flight._id)]);
    await bookings.expireBooking(booking._id, 'test');
    await bookingModel.updateOne(
      { _id: booking._id, 'actions.kind': 'expiry-notification' },
      { $set: { 'actions.$.attempts': MAX_ATTEMPTS } },
    );
    await actions.deliverPending(50, new Date(Date.now() + 3 * 3_600_000));
    expect((await actionOf(booking._id, 'expiry-notification')).status).toBe('pending');
  });

  // ----------------------------------------------------------- refunds (provider contract)

  it('the refund action, once handed over, becomes one refund for the right booking, user, payment, currency and amount', async () => {
    const flight = await newFlight();
    const { user, booking, payment } = await paidBooking([String(flight._id)]);
    await bookings.cancelByUser(String(booking._id), user);
    const persisted = await actionOf(booking._id, 'refund-request');

    // Exactly what FlightActionsService would hand over, sent straight to the real receiver.
    const payload = {
      id: persisted.id,
      bookingId: String(booking._id),
      userId: String(user.userId),
      kind: persisted.kind,
      reference: booking.bookingReference,
      paymentId: persisted.paymentId,
      amountMinor: persisted.amountMinor,
      currency: persisted.currency,
    };
    const receiver = moduleRef.get(BookingPaymentsReceiver, { strict: false });
    await receiver.deliver(payload);
    await receiver.deliver(payload); // a repeated delivery

    const refunds = await refundModel.find({});
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({ amountMinor: 22500, currency: booking.currency, status: RefundStatus.REFUNDED });
    expect(String(refunds[0].bookingId)).toBe(String(booking._id));
    expect(String(refunds[0].userId)).toBe(String(user.userId));
    expect(String(refunds[0].paymentId)).toBe(String(payment._id));
    expect(Number.isInteger(refunds[0].amountMinor)).toBe(true);
    expect(stripeCalls.refunds).toEqual([{ paymentIntentId: payment.stripePaymentIntentId, amountMinor: 22500 }]);
  });

  it.each(['bookingId', 'userId', 'currency', 'multiple'] as const)(
    'rejects refund requests with mismatched %s',
    async (field) => {
      const flight = await newFlight();
      const { user, booking, payment } =
        await paidBooking([String(flight._id)]);

      const receiver = moduleRef.get(
        BookingPaymentsReceiver,
        { strict: false },
      );

      const payload = {
        id: `flight:${booking._id}:refund-request`,
        bookingId: String(booking._id),
        userId: String(user.userId),
        kind: 'refund-request' as const,
        paymentId: String(payment._id),
        amountMinor: 22500,
        currency: booking.currency,
      };

      if (field === 'bookingId' || field === 'multiple') {
        payload.bookingId = String(new Types.ObjectId());
      }
      if (field === 'userId' || field === 'multiple') {
        payload.userId = String(new Types.ObjectId());
      }
      if (field === 'currency' || field === 'multiple') {
        payload.currency = booking.currency === 'EUR' ? 'USD' : 'EUR';
      }

      const before = await paymentModel.findById(payment._id);

      await expect(receiver.deliver(payload))
        .rejects.toThrow('Refund request does not match the payment');

      expect(await refundModel.countDocuments({})).toBe(0);
      expect(stripeCalls.refunds).toEqual([]);

      const after = await paymentModel.findById(payment._id);
      expect(after!.refundedMinor).toBe(before!.refundedMinor);
    },
  );
});
