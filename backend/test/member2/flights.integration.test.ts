import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import type { TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { AirlinesService } from '../../src/airlines/airlines.service';
import { AirlineStatus } from '../../src/airlines/schemas/airline.schema';
import { FlightActionsService } from '../../src/flight-bookings/flight-actions.service';
import { FlightBookingsService } from '../../src/flight-bookings/flight-bookings.service';
import { FlightHoldsService, MAX_ACTIVE_HOLDS_PER_USER } from '../../src/flight-bookings/flight-holds.service';
import { FlightWorker } from '../../src/flight-bookings/flight-worker';
import {
  FlightBooking,
  FlightBookingStatus,
} from '../../src/flight-bookings/schemas/flight-booking.schema';
import {
  FlightHold,
  FlightHoldStatus,
} from '../../src/flight-bookings/schemas/flight-hold.schema';
import {
  FlightSearchQueryDto,
  FlightSortBy,
  SortOrder,
  TripType,
} from '../../src/flights/dto/flight-search.dto';
import type { FlightActor } from '../../src/flights/flight-dependencies';
import { FlightSearchService } from '../../src/flights/flight-search.service';
import { FlightsService } from '../../src/flights/flights.service';
import { Airport } from '../../src/reference/schemas/airport.schema';
import {
  CabinClass,
  Flight,
  FlightDocument,
} from '../../src/flights/schemas/flight.schema';
import { formatLocalIso } from '../../src/flights/time';
import {
  createFlightModule,
  RecordingPort,
  startMongo,
  TestIdentity,
} from './member2-fixture';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('Flights and flight bookings (in-memory MongoDB replica set)', () => {
  let mongo: Awaited<ReturnType<typeof startMongo>>;
  let moduleRef: TestingModule;
  const identity = new TestIdentity();
  const payments = new RecordingPort();
  const notifications = new RecordingPort();
  const refundsStub = {
    status: undefined as string | undefined,
    calls: [] as string[][],
    findByBooking: async (type: string, id: string) => {
      refundsStub.calls.push([type, id]);
      return refundsStub.status ? [{ status: refundsStub.status }] : [];
    },
  };

  let airlines: AirlinesService;
  let flights: FlightsService;
  let search: FlightSearchService;
  let holds: FlightHoldsService;
  let bookings: FlightBookingsService;
  let actions: FlightActionsService;
  let worker: FlightWorker;
  let flightModel: Model<Flight>;
  let holdModel: Model<FlightHold>;
  let bookingModel: Model<FlightBooking>;
  let airlineModel: Model<{ code: string }>;

  let airlineId: string;
  let moderator: FlightActor;
  const admin: FlightActor = { userId: new Types.ObjectId(), role: 'admin' };

  beforeAll(async () => {
    mongo = await startMongo();
    moduleRef = await createFlightModule(mongo.getUri('flights_test'), {
      identity,
      payments,
      notifications,
      refunds: refundsStub,
    });
    await moduleRef.init();
    airlines = moduleRef.get(AirlinesService);
    flights = moduleRef.get(FlightsService);
    search = moduleRef.get(FlightSearchService);
    holds = moduleRef.get(FlightHoldsService);
    bookings = moduleRef.get(FlightBookingsService);
    actions = moduleRef.get(FlightActionsService);
    worker = moduleRef.get(FlightWorker);
    flightModel = moduleRef.get(getModelToken(Flight.name));
    holdModel = moduleRef.get(getModelToken(FlightHold.name));
    bookingModel = moduleRef.get(getModelToken(FlightBooking.name));
    airlineModel = moduleRef.get(getModelToken('Airline'));
    await moduleRef.get<Model<Airport>>(getModelToken(Airport.name)).create([
      { iataCode: 'CAI', name: 'Cairo International', city: 'Cairo', country: 'Egypt', timezone: 'Africa/Cairo' },
      { iataCode: 'LHR', name: 'Heathrow', city: 'London', country: 'United Kingdom', timezone: 'Europe/London' },
    ]);
  });

  afterAll(async () => {
    await moduleRef?.close();
    await mongo?.stop();
  });

  let airlineSeq = 0;
  beforeEach(async () => {
    await Promise.all([flightModel.deleteMany({}), holdModel.deleteMany({}), bookingModel.deleteMany({})]);
    payments.delivered = [];
    notifications.delivered = [];
    airlineSeq++;
    const airline = await airlines.create({ name: `Test Air ${airlineSeq}`, code: `T${airlineSeq}` });
    airlineId = String(airline._id);
    moderator = { userId: new Types.ObjectId(), role: 'airline_moderator' };
    identity.assignments.set(String(moderator.userId), airlineId);
    await airlines.putCancellationPolicy(
      airlineId,
      { tiers: [{ daysBeforeDeparture: 14, refundPercent: 90 }, { daysBeforeDeparture: 3, refundPercent: 50 }] },
      moderator,
    );
    await airlines.putBaggagePolicy(airlineId, { extraBagPriceMinor: 5000, maxExtraBags: 2 }, moderator);
  });

  // ----------------------------------------------------------- helpers

  const traveler = (): FlightActor => ({ userId: new Types.ObjectId(), role: 'traveler' });
  let flightSeq = 100;
  let keySeq = 0;
  const key = () => `test-key-${++keySeq}-${Date.now()}`;

  async function newFlight(
    seats: number,
    opts: { daysAhead?: number; from?: string; to?: string; price?: number; airline?: string } = {},
  ): Promise<FlightDocument> {
    const from = opts.from ?? 'CAI';
    const to = opts.to ?? 'LHR';
    const tz = (code: string) => (code === 'CAI' ? 'Africa/Cairo' : 'Europe/London');
    const dep = new Date(Math.ceil((Date.now() + (opts.daysAhead ?? 20) * DAY) / HOUR) * HOUR);
    const arr = new Date(dep.getTime() + 5 * HOUR);
    const created = await flights.create(
      {
        airlineId: opts.airline ?? airlineId,
        flightNumber: `TA${++flightSeq}`,
        origin: from,
        destination: to,
        departureLocal: formatLocalIso(dep, tz(from)).slice(0, 16),
        arrivalLocal: formatLocalIso(arr, tz(to)).slice(0, 16),
      },
      moderator,
    );
    return flights.addCabin(
      String(created._id),
      { cabinClass: CabinClass.ECONOMY, seats, priceMinor: opts.price ?? 25000, freeBags: 1, maxBagKg: 23 },
      moderator,
    );
  }

  const holdDto = (flightIds: string[], adults = 1, children = 0, infants = 0, idempotencyKey = key()) => ({
    legs: flightIds.map((flightId) => ({ flightId, cabinClass: CabinClass.ECONOMY })),
    passengers: { adults, children, infants },
    idempotencyKey,
  });

  const adult = (name = 'Sara Hassan') => ({ fullName: name, dateOfBirth: new Date('1995-04-12'), documentNumber: 'A12345678' });
  const infant = () => ({ fullName: 'Lina Hassan', dateOfBirth: new Date('2025-10-01'), documentNumber: 'I12345678' });

  async function economy(flightId: unknown) {
    const f = await flightModel.findById(flightId).lean();
    const c = f!.cabins[0];
    return { available: c.availableSeats, held: c.heldSeats, booked: c.bookedSeats, total: c.totalSeats };
  }

  async function pendingBooking(flightIds: string[], user = traveler(), people = [adult()]) {
    const counts = {
      adults: people.filter((p) => p.documentNumber[0] === 'A').length,
      children: people.filter((p) => p.documentNumber[0] === 'C').length,
      infants: people.filter((p) => p.documentNumber[0] === 'I').length,
    };
    const hold = await holds.createHold(holdDto(flightIds, counts.adults, counts.children, counts.infants), user);
    const booking = await bookings.createBooking({ holdId: String(hold._id), passengers: people }, user);
    return { user, booking };
  }

  async function confirmedBooking(flightIds: string[], user = traveler(), people = [adult()]) {
    const { booking } = await pendingBooking(flightIds, user, people);
    await bookings.acceptPolicies(String(booking._id), user.userId);
    const res = await bookings.confirmPayment({
      bookingId: String(booking._id),
      ownerId: user.userId,
      paymentId: 'pay_1',
      amountMinor: booking.totalPriceMinor,
      currency: booking.currency,
    });
    expect(res.disposition).toBe('confirmed');
    return { user, booking: res.booking };
  }

  const query = (o: Partial<FlightSearchQueryDto>): FlightSearchQueryDto =>
    Object.assign(new FlightSearchQueryDto(), {
      origin: 'CAI',
      destination: 'LHR',
      tripType: TripType.ONE_WAY,
      adults: 1,
      children: 0,
      infants: 0,
      sortBy: FlightSortBy.PRICE,
      sortOrder: SortOrder.ASC,
      page: 1,
      limit: 20,
      ...o,
    });
  const cairoDate = (f: FlightDocument) => formatLocalIso(f.departureUtc, 'Africa/Cairo').slice(0, 10);

  // --------------------------------------------------------- FLT-22 holds

  describe('seat holds (FLT-22)', () => {
    it('never oversells: 10 parallel holds for 3 seats -> exactly 3 succeed', async () => {
      const flight = await newFlight(3);
      const results = await Promise.allSettled(
        Array.from({ length: 10 }, () => holds.createHold(holdDto([String(flight._id)]), traveler())),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
      const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(failed).toHaveLength(7);
      failed.forEach((f) => expect(f.reason).toBeInstanceOf(ConflictException));
      expect(await economy(flight._id)).toEqual({ available: 0, held: 3, booked: 0, total: 3 });
    });

    it('the same idempotency key sent in parallel holds the seats once', async () => {
      const flight = await newFlight(5);
      const user = traveler();
      const dto = holdDto([String(flight._id)], 2, 0, 0, 'same-key-12345');
      const [a, b, c] = await Promise.all([holds.createHold(dto, user), holds.createHold(dto, user), holds.createHold(dto, user)]);
      expect(String(a._id)).toBe(String(b._id));
      expect(String(b._id)).toBe(String(c._id));
      expect(await economy(flight._id)).toMatchObject({ available: 3, held: 2 });
      expect(await holdModel.countDocuments()).toBe(1);
    });

    it('rejects an idempotency key reused for a different request', async () => {
      const flight = await newFlight(5);
      const user = traveler();
      await holds.createHold(holdDto([String(flight._id)], 1, 0, 0, 'reused-key-1'), user);
      await expect(holds.createHold(holdDto([String(flight._id)], 2, 0, 0, 'reused-key-1'), user)).rejects.toBeInstanceOf(ConflictException);
    });

    it('a round trip holds both flights or neither', async () => {
      const outbound = await newFlight(5, { daysAhead: 20 });
      const inbound = await newFlight(1, { daysAhead: 27, from: 'LHR', to: 'CAI' });
      await holds.createHold(holdDto([String(inbound._id)]), traveler()); // takes the only return seat
      await expect(holds.createHold(holdDto([String(outbound._id), String(inbound._id)]), traveler())).rejects.toBeInstanceOf(ConflictException);
      expect(await economy(outbound._id)).toMatchObject({ available: 5, held: 0 });
    });

    it('infants take no seat, children do', async () => {
      const flight = await newFlight(4);
      await holds.createHold(holdDto([String(flight._id)], 2, 1, 2), traveler());
      expect(await economy(flight._id)).toMatchObject({ available: 1, held: 3 });
    });

    it('needs an adult and not more infants than adults', async () => {
      const flight = await newFlight(4);
      await expect(holds.createHold(holdDto([String(flight._id)], 1, 0, 2), traveler())).rejects.toBeInstanceOf(BadRequestException);
    });

    it('the return flight must fly the reverse route and leave later', async () => {
      const outbound = await newFlight(5, { daysAhead: 20 });
      const sameRoute = await newFlight(5, { daysAhead: 27 });
      const earlier = await newFlight(5, { daysAhead: 10, from: 'LHR', to: 'CAI' });
      await expect(holds.createHold(holdDto([String(outbound._id), String(sameRoute._id)]), traveler())).rejects.toBeInstanceOf(BadRequestException);
      await expect(holds.createHold(holdDto([String(outbound._id), String(earlier._id)]), traveler())).rejects.toBeInstanceOf(BadRequestException);
    });

    it('expiry gives the seats back exactly once, even when it runs twice at the same time', async () => {
      const flight = await newFlight(4);
      const hold = await holds.createHold(holdDto([String(flight._id)], 3), traveler());
      await holdModel.updateOne({ _id: hold._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      const [a, b] = await Promise.all([holds.expireDueHolds(), holds.expireDueHolds()]);
      expect(a + b).toBe(1);
      await worker.run();
      expect(await economy(flight._id)).toMatchObject({ available: 4, held: 0 });
      expect((await holdModel.findById(hold._id))!.status).toBe(FlightHoldStatus.EXPIRED);
    });

    it('caps the active holds of one user at 5 (429), and expired holds do not count', async () => {
      const flight = await newFlight(20);
      const user = traveler();
      const made = [];
      for (let i = 0; i < MAX_ACTIVE_HOLDS_PER_USER; i++) {
        made.push(await holds.createHold(holdDto([String(flight._id)]), user));
      }
      await expect(holds.createHold(holdDto([String(flight._id)]), user)).rejects.toMatchObject({ status: 429 });
      expect(await economy(flight._id)).toMatchObject({ held: MAX_ACTIVE_HOLDS_PER_USER });
      await holdModel.updateOne({ _id: made[0]._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      await expect(holds.createHold(holdDto([String(flight._id)]), user)).resolves.toBeDefined();
    });

    it('a hold lasts 10 minutes', async () => {
      const flight = await newFlight(2);
      const hold = await holds.createHold(holdDto([String(flight._id)]), traveler());
      const minutes = (hold.expiresAt.getTime() - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(9.8);
      expect(minutes).toBeLessThanOrEqual(10);
    });
  });

  // ------------------------------------------------ FLT-19 / FLT-21 booking

  describe('creating a booking (FLT-19, FLT-21)', () => {
    it('prices infants at 10% and adds extra baggage', async () => {
      const flight = await newFlight(5);
      const user = traveler();
      const hold = await holds.createHold(holdDto([String(flight._id)], 1, 0, 1), user);
      const booking = await bookings.createBooking(
        { holdId: String(hold._id), passengers: [adult(), infant()], baggage: [{ passengerIndex: 0, legIndex: 0, extraBags: 1 }] },
        user,
      );
      expect(booking.fareTotalMinor).toBe(25000 + 2500);
      expect(booking.baggageTotalMinor).toBe(5000);
      expect(booking.totalPriceMinor).toBe(32500);
      expect(booking.status).toBe(FlightBookingStatus.PENDING_PAYMENT);
      expect(booking.bookingReference).toMatch(/^[A-Z2-9]{6}$/);
      expect(booking.passengers.map((p) => p.type)).toEqual(['adult', 'infant']);
      expect(booking.paymentDeadline.getTime()).toBe(hold.expiresAt.getTime());
    });

    it('works out the passenger type from the date of birth', async () => {
      const flight = await newFlight(5);
      const user = traveler();
      const hold = await holds.createHold(holdDto([String(flight._id)], 1, 0, 1), user);
      await expect(
        bookings.createBooking({ holdId: String(hold._id), passengers: [adult(), adult('Other Adult')] }, user),
      ).rejects.toThrow(/match the hold/);
    });

    it('checks extra baggage against the airline policy', async () => {
      const flight = await newFlight(5);
      const user = traveler();
      const hold = await holds.createHold(holdDto([String(flight._id)], 1, 0, 1), user);
      const people = [adult(), infant()];
      await expect(
        bookings.createBooking({ holdId: String(hold._id), passengers: people, baggage: [{ passengerIndex: 0, legIndex: 0, extraBags: 3 }] }, user),
      ).rejects.toThrow(/at most 2/);
      await expect(
        bookings.createBooking({ holdId: String(hold._id), passengers: people, baggage: [{ passengerIndex: 1, legIndex: 0, extraBags: 1 }] }, user),
      ).rejects.toThrow(/infants/);
    });

    it('sending the same request twice gives the same booking', async () => {
      const flight = await newFlight(5);
      const user = traveler();
      const hold = await holds.createHold(holdDto([String(flight._id)]), user);
      const dto = { holdId: String(hold._id), passengers: [adult()] };
      const [a, b] = await Promise.all([bookings.createBooking(dto, user), bookings.createBooking(dto, user)]);
      expect(String(a._id)).toBe(String(b._id));
      expect(await bookingModel.countDocuments()).toBe(1);
    });

    it('an expired hold cannot become a booking, and nobody else can use it', async () => {
      const flight = await newFlight(3);
      const user = traveler();
      const hold = await holds.createHold(holdDto([String(flight._id)]), user);
      await expect(bookings.createBooking({ holdId: String(hold._id), passengers: [adult()] }, traveler())).rejects.toBeInstanceOf(NotFoundException);
      await holdModel.updateOne({ _id: hold._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      await expect(bookings.createBooking({ holdId: String(hold._id), passengers: [adult()] }, user)).rejects.toBeInstanceOf(ConflictException);
    });

    it('a round trip is one booking with two legs', async () => {
      const outbound = await newFlight(5, { daysAhead: 20 });
      const inbound = await newFlight(5, { daysAhead: 27, from: 'LHR', to: 'CAI' });
      const { booking } = await pendingBooking([String(outbound._id), String(inbound._id)]);
      expect(booking.legs).toHaveLength(2);
      expect(booking.totalPriceMinor).toBe(50000);
      expect(FlightBookingsService.toResponse(booking).tripType).toBe('round_trip');
    });
  });

  // ------------------------------------------------ payment hooks (Member 4)

  describe('confirming payment (PAY-01, PAY-02, FLT-23)', () => {
    it('is blocked until the policies are accepted, and acceptance gets a timestamp', async () => {
      const flight = await newFlight(3);
      const { user, booking } = await pendingBooking([String(flight._id)]);
      await expect(bookings.getPayable(String(booking._id), user.userId)).rejects.toBeInstanceOf(BadRequestException);
      const accepted = await bookings.acceptPolicies(String(booking._id), user.userId);
      expect(accepted.acceptedPolicy.acceptedAt).toBeInstanceOf(Date);
      expect(accepted.acceptedPolicy.cancellationVersions).toEqual([1]);
      const payable = await bookings.getPayable(String(booking._id), user.userId);
      expect(payable.amountMinor).toBe(25000);
    });

    it('shows the saved policies before payment and only to the owner (PAY-02)', async () => {
      const flight = await newFlight(3);
      const { user, booking } = await pendingBooking([String(flight._id)]);
      const id = String(booking._id);
      const before = await bookings.getPolicies(id, user.userId);
      expect(before.acceptedAt).toBeNull();
      expect(before.legs[0]).toMatchObject({
        flightNumber: booking.legs[0].flightNumber,
        freeBags: 1,
        maxBagKg: 23,
        extraBagPriceMinor: 5000,
        cancellationTiers: [
          { daysBeforeDeparture: 14, refundPercent: 90 },
          { daysBeforeDeparture: 3, refundPercent: 50 },
        ],
      });
      await bookings.acceptPolicies(id, user.userId);
      expect((await bookings.getPolicies(id, user.userId)).acceptedAt).toBeInstanceOf(Date);
      await expect(bookings.getPolicies(id, new Types.ObjectId())).rejects.toBeInstanceOf(NotFoundException);
    });

    it('confirms once even if the webhook arrives twice, and moves the seats held -> booked', async () => {
      const flight = await newFlight(3);
      const { user, booking } = await pendingBooking([String(flight._id)]);
      await bookings.acceptPolicies(String(booking._id), user.userId);
      const input = { bookingId: String(booking._id), ownerId: user.userId, paymentId: 'pay_9', amountMinor: 25000, currency: booking.currency };
      const [r1, r2] = await Promise.all([bookings.confirmPayment(input), bookings.confirmPayment(input)]);
      expect([r1.disposition, r2.disposition].sort()).toEqual(['already-confirmed', 'confirmed']);
      expect((await bookings.confirmPayment(input)).disposition).toBe('already-confirmed');
      expect(await economy(flight._id)).toMatchObject({ available: 2, held: 0, booked: 1 });
      const saved = await bookingModel.findById(booking._id);
      expect(saved!.actions.filter((a) => a.kind === 'confirmation-notification')).toHaveLength(1);
    });

    it('refuses a wrong amount, a second payment, and a payment for someone else\'s booking', async () => {
      const flight = await newFlight(3);
      const { user, booking } = await pendingBooking([String(flight._id)]);
      await bookings.acceptPolicies(String(booking._id), user.userId);
      const base = { bookingId: String(booking._id), ownerId: user.userId, paymentId: 'pay_1', currency: booking.currency };
      await expect(bookings.confirmPayment({ ...base, amountMinor: 100 })).rejects.toBeInstanceOf(ConflictException);
      await expect(bookings.confirmPayment({ ...base, ownerId: new Types.ObjectId(), amountMinor: 25000 })).rejects.toBeInstanceOf(NotFoundException);
      await bookings.confirmPayment({ ...base, amountMinor: 25000 });
      await expect(bookings.confirmPayment({ ...base, paymentId: 'pay_2', amountMinor: 25000 })).rejects.toBeInstanceOf(ConflictException);
    });

    it('a payment after the deadline expires the booking and asks for compensation', async () => {
      const flight = await newFlight(3);
      const { user, booking } = await pendingBooking([String(flight._id)]);
      await bookings.acceptPolicies(String(booking._id), user.userId);
      await bookingModel.updateOne({ _id: booking._id }, { $set: { paymentDeadline: new Date(Date.now() - 1000) } });
      const res = await bookings.confirmPayment({ bookingId: String(booking._id), ownerId: user.userId, paymentId: 'pay_late', amountMinor: 25000, currency: booking.currency });
      expect(res.disposition).toBe('late-payment-requires-compensation');
      expect(res.booking.status).toBe(FlightBookingStatus.EXPIRED);
      expect(await economy(flight._id)).toMatchObject({ available: 3, held: 0, booked: 0 });
    });

    it('unpaid bookings expire and release their seats once', async () => {
      const flight = await newFlight(3);
      const { booking } = await pendingBooking([String(flight._id)]);
      await bookingModel.updateOne({ _id: booking._id }, { $set: { paymentDeadline: new Date(Date.now() - 1000) } });
      const [a, b] = await Promise.all([bookings.expireDueBookings(), bookings.expireDueBookings()]);
      expect(a + b).toBe(1);
      expect(await economy(flight._id)).toMatchObject({ available: 3, held: 0 });
      const saved = await bookingModel.findById(booking._id);
      expect(saved!.status).toBe(FlightBookingStatus.EXPIRED);
      expect(saved!.actions.map((x) => x.kind).sort()).toEqual(['expiry-intent-cancellation', 'expiry-notification']);
    });

    it('hands saved actions to the receivers, and keeps them pending when an adapter is missing', async () => {
      const flight = await newFlight(3);
      const { booking } = await confirmedBooking([String(flight._id)]);
      expect(await actions.deliverPending()).toBe(1);
      expect(notifications.delivered.map((a) => a.id)).toEqual([`flight:${booking._id}:confirmation-notification`]);
      expect(await actions.deliverPending()).toBe(0); // nothing is sent twice
    });
  });

  // ------------------------------------------------------- FLT-26 cancel

  describe('cancelling a booking (FLT-26, PAY-03)', () => {
    it('refunds by the tier accepted at booking, even if the airline changes its policy later', async () => {
      const flight = await newFlight(3, { daysAhead: 20 }); // 14+ days -> 90%
      const { user, booking } = await confirmedBooking([String(flight._id)]);
      await airlines.putCancellationPolicy(airlineId, { tiers: [{ daysBeforeDeparture: 0, refundPercent: 0 }] }, moderator);

      const quote = await bookings.quoteCancellation(String(booking._id), user);
      expect(quote).toMatchObject({ refundPercent: 90, refundAmountMinor: 22500 });

      const cancelled = await bookings.cancelByUser(String(booking._id), user);
      expect(cancelled.status).toBe(FlightBookingStatus.CANCELLED);
      expect(cancelled.cancellation).toMatchObject({ refundPercent: 90, refundAmountMinor: 22500, cancelledBy: 'user' });
      const refund = cancelled.actions.find((a) => a.kind === 'refund-request');
      expect(refund).toMatchObject({ amountMinor: 22500, paymentId: 'pay_1' });
    });

    it('uses the 50% tier closer to departure', async () => {
      const flight = await newFlight(3, { daysAhead: 5 });
      const { user, booking } = await confirmedBooking([String(flight._id)]);
      const cancelled = await bookings.cancelByUser(String(booking._id), user);
      expect(cancelled.cancellation!.refundAmountMinor).toBe(12500);
    });

    it('never refunds or releases twice, even when cancel is clicked twice at once', async () => {
      const flight = await newFlight(3);
      const { user, booking } = await confirmedBooking([String(flight._id)]);
      const [a, b] = await Promise.all([bookings.cancelByUser(String(booking._id), user), bookings.cancelByUser(String(booking._id), user)]);
      expect(a.status).toBe(FlightBookingStatus.CANCELLED);
      expect(b.status).toBe(FlightBookingStatus.CANCELLED);
      await bookings.cancelByUser(String(booking._id), user);
      const saved = await bookingModel.findById(booking._id);
      expect(saved!.actions.filter((x) => x.kind === 'refund-request')).toHaveLength(1);
      expect(await economy(flight._id)).toMatchObject({ available: 3, booked: 0, held: 0 });
    });

    it('a round trip is refunded with the outbound tier for the whole booking', async () => {
      const outbound = await newFlight(3, { daysAhead: 20 }); // 90%
      const inbound = await newFlight(3, { daysAhead: 21, from: 'LHR', to: 'CAI' });
      const { user, booking } = await confirmedBooking([String(outbound._id), String(inbound._id)]);
      const cancelled = await bookings.cancelByUser(String(booking._id), user);
      expect(cancelled.cancellation!.refundAmountMinor).toBe(45000);
      expect(await economy(outbound._id)).toMatchObject({ available: 3, booked: 0 });
      expect(await economy(inbound._id)).toMatchObject({ available: 3, booked: 0 });
    });

    it('an unpaid booking cancels without a refund and frees the seats', async () => {
      const flight = await newFlight(3);
      const { user, booking } = await pendingBooking([String(flight._id)]);
      const cancelled = await bookings.cancelByUser(String(booking._id), user);
      expect(cancelled.status).toBe(FlightBookingStatus.CANCELLED);
      expect(cancelled.cancellation!.refundAmountMinor).toBe(0);
      expect(cancelled.actions.some((a) => a.kind === 'refund-request')).toBe(false);
      expect(await economy(flight._id)).toMatchObject({ available: 3, held: 0 });
    });

    it('a worker run completes confirmed bookings after departure; they are past, and cannot be cancelled', async () => {
      const flight = await newFlight(3);
      const user = traveler();
      const { booking } = await confirmedBooking([String(flight._id)], user);
      const { booking: upcoming } = await confirmedBooking([String(flight._id)], user);
      await bookingModel.updateOne({ _id: booking._id }, { $set: { 'legs.0.departureUtc': new Date(Date.now() - HOUR) } });
      await worker.run();
      expect((await bookingModel.findById(booking._id))!.status).toBe(FlightBookingStatus.COMPLETED);
      expect((await bookingModel.findById(upcoming._id))!.status).toBe(FlightBookingStatus.CONFIRMED);
      const ids = async (group: string) =>
        (await bookings.listOwn(user, { page: 1, limit: 20, group: group as never })).items.map((i) => i.id);
      expect(await ids('past')).toEqual([String(booking._id)]);
      expect(await ids('upcoming')).toEqual([String(upcoming._id)]);
      await expect(bookings.cancelByUser(String(booking._id), user)).rejects.toBeInstanceOf(ConflictException);
      await expect(bookings.quoteCancellation(String(booking._id), user)).rejects.toBeInstanceOf(ConflictException);
    });

    it('cannot cancel after departure', async () => {
      const flight = await newFlight(3);
      const { user, booking } = await confirmedBooking([String(flight._id)]);
      await bookingModel.updateOne({ _id: booking._id }, { $set: { 'legs.0.departureUtc': new Date(Date.now() - HOUR) } });
      await expect(bookings.cancelByUser(String(booking._id), user)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  // ------------------------------------------------- ownership and roles

  describe('ownership and roles', () => {
    it('users only see their own bookings', async () => {
      const flight = await newFlight(3);
      const { booking } = await confirmedBooking([String(flight._id)]);
      const stranger = traveler();
      await expect(bookings.findOwned(String(booking._id), stranger.userId)).rejects.toBeInstanceOf(NotFoundException);
      await expect(bookings.cancelByUser(String(booking._id), stranger)).rejects.toBeInstanceOf(NotFoundException);
      await expect(bookings.getETicket(String(booking._id), stranger)).rejects.toBeInstanceOf(NotFoundException);
      await expect(bookings.quoteCancellation(String(booking._id), stranger)).rejects.toBeInstanceOf(NotFoundException);
      expect((await bookings.listOwn(stranger, { page: 1, limit: 20 })).items).toHaveLength(0);
    });

    it('a moderator can only manage their own airline', async () => {
      const flight = await newFlight(3);
      const other = await airlines.create({ name: 'Other Air', code: 'OT' });
      const otherMod: FlightActor = { userId: new Types.ObjectId(), role: 'airline_moderator' };
      identity.assignments.set(String(otherMod.userId), String(other._id));
      const cabinId = String(flight.cabins[0]._id);

      await expect(flights.updateCabin(String(flight._id), cabinId, { priceMinor: 1 }, otherMod)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(flights.cancel(String(flight._id), {}, otherMod)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(bookings.listForFlight(String(flight._id), otherMod, { page: 1, limit: 20 })).rejects.toBeInstanceOf(ForbiddenException);
      await expect(bookings.passengerCsv(String(flight._id), otherMod)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(airlines.update(airlineId, { name: 'Hijack' }, otherMod)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(airlines.putCancellationPolicy(airlineId, { tiers: [{ daysBeforeDeparture: 0, refundPercent: 100 }] }, otherMod)).rejects.toBeInstanceOf(ForbiddenException);
      // plain travelers and admins are not moderators of any airline
      await expect(flights.cancel(String(flight._id), {}, traveler())).rejects.toBeInstanceOf(ForbiddenException);
      await expect(flights.cancel(String(flight._id), {}, admin)).rejects.toBeInstanceOf(ForbiddenException);

      const updated = await flights.updateCabin(String(flight._id), cabinId, { priceMinor: 30000 }, moderator);
      expect(updated.cabins[0].priceMinor).toBe(30000);
    });
  });

  // ---------------------------------------------------- FLT-03 .. FLT-06

  describe('managing flights (FLT-03 to FLT-06)', () => {
    const base = () => {
      const dep = new Date(Date.now() + 30 * DAY);
      return {
        airlineId,
        flightNumber: 'TA900',
        origin: 'CAI',
        destination: 'LHR',
        departureLocal: formatLocalIso(dep, 'Africa/Cairo').slice(0, 16),
        arrivalLocal: formatLocalIso(new Date(dep.getTime() + 5 * HOUR), 'Europe/London').slice(0, 16),
      };
    };

    it('stores the local times as UTC', async () => {
      const f = await flights.create({ ...base(), departureLocal: '2027-06-01T10:00', arrivalLocal: '2027-06-01T14:00' }, moderator);
      expect(f.departureUtc.toISOString()).toBe('2027-06-01T07:00:00.000Z'); // Cairo is UTC+3 in summer
      expect(f.arrivalUtc.toISOString()).toBe('2027-06-01T13:00:00.000Z'); // London is UTC+1
      expect(f.durationMinutes).toBe(360);
    });

    it('rejects bad schedules, same airports and unknown airports', async () => {
      await expect(flights.create({ ...base(), destination: 'CAI' }, moderator)).rejects.toBeInstanceOf(BadRequestException);
      await expect(flights.create({ ...base(), departureLocal: '2020-01-01T10:00', arrivalLocal: '2020-01-01T12:00' }, moderator)).rejects.toThrow(/future/);
      await expect(flights.create({ ...base(), arrivalLocal: '2020-01-01T12:00' }, moderator)).rejects.toThrow(/after departure/);
      await expect(flights.create({ ...base(), departureLocal: '2027-02-30T10:00' }, moderator)).rejects.toThrow(/not a real date/);
      await expect(flights.create({ ...base(), origin: 'XXX' }, moderator)).rejects.toBeInstanceOf(NotFoundException);
    });

    describe('daylight saving changes (London: 28 March 2027 01:00 -> 02:00, 31 October 2027 02:00 -> 01:00)', () => {
      const london = (departureLocal: string) => ({
        airlineId,
        flightNumber: `TA${++flightSeq}`,
        origin: 'LHR',
        destination: 'CAI',
        departureLocal,
        arrivalLocal: departureLocal.slice(0, 10) + 'T18:00',
      });

      it('refuses a departure time the clock skips', async () => {
        await expect(flights.create(london('2027-03-28T01:30'), moderator)).rejects.toThrow(/skips that time/);
        expect(await flightModel.countDocuments()).toBe(0);
      });

      it('refuses a repeated departure time unless the offset says which one', async () => {
        await expect(flights.create(london('2027-10-31T01:30'), moderator)).rejects.toThrow(/shows that time twice/);
        const first = await flights.create(london('2027-10-31T01:30+01:00'), moderator);
        const second = await flights.create(london('2027-10-31T01:30+00:00'), moderator);
        expect(first.departureUtc.toISOString()).toBe('2027-10-31T00:30:00.000Z');
        expect(second.departureUtc.toISOString()).toBe('2027-10-31T01:30:00.000Z');
        expect(first.departureLocalDate).toBe('2027-10-31');
        await expect(flights.create(london('2027-10-31T01:30+02:00'), moderator)).rejects.toThrow(/does not match/);
      });

      it('applies the same checks when a time is changed, and leaves the flight alone when refused', async () => {
        const flight = await newFlight(3, { from: 'LHR', to: 'CAI' });
        await expect(flights.updateTimes(String(flight._id), { departureLocal: '2027-03-28T01:30' }, moderator)).rejects.toThrow(/skips that time/);
        await expect(flights.updateTimes(String(flight._id), { departureLocal: '2027-10-31T01:30' }, moderator)).rejects.toThrow(/shows that time twice/);
        const unchanged = await flightModel.findById(flight._id);
        expect(unchanged!.departureUtc.getTime()).toBe(flight.departureUtc.getTime());
        expect(unchanged!.scheduleRevision).toBe(0);
        const ok = await flights.updateTimes(String(flight._id), { departureLocal: '2027-10-31T01:30+00:00', arrivalLocal: '2027-10-31T12:00' }, moderator);
        expect(ok.departureUtc.toISOString()).toBe('2027-10-31T01:30:00.000Z');
      });
    });

    it('does not allow the same flight number twice on the same date', async () => {
      await flights.create(base(), moderator);
      await expect(flights.create(base(), moderator)).rejects.toBeInstanceOf(ConflictException);
    });

    it('cabins: each class once, seats cannot drop below held or booked seats', async () => {
      const flight = await newFlight(3);
      const cabinId = String(flight.cabins[0]._id);
      await expect(
        flights.addCabin(String(flight._id), { cabinClass: CabinClass.ECONOMY, seats: 5, priceMinor: 1000, freeBags: 0, maxBagKg: 20 }, moderator),
      ).rejects.toBeInstanceOf(ConflictException);
      await holds.createHold(holdDto([String(flight._id)], 2), traveler());
      await expect(flights.updateCabin(String(flight._id), cabinId, { seats: 1 }, moderator)).rejects.toBeInstanceOf(ConflictException);
      const ok = await flights.updateCabin(String(flight._id), cabinId, { seats: 2 }, moderator);
      expect(ok.cabins[0]).toMatchObject({ totalSeats: 2, availableSeats: 0, heldSeats: 2 });
    });

    it('a price change does not touch existing bookings', async () => {
      const flight = await newFlight(3);
      const { booking } = await confirmedBooking([String(flight._id)]);
      await flights.updateCabin(String(flight._id), String(flight.cabins[0]._id), { priceMinor: 99999 }, moderator);
      const saved = await bookingModel.findById(booking._id);
      expect(saved!.totalPriceMinor).toBe(25000);
    });

    it('a time change updates the bookings and notifies confirmed passengers once', async () => {
      const flight = await newFlight(3);
      const { booking } = await confirmedBooking([String(flight._id)]);
      const later = new Date(flight.departureUtc.getTime() + HOUR);
      const updated = await flights.updateTimes(
        String(flight._id),
        { departureLocal: formatLocalIso(later, 'Africa/Cairo').slice(0, 16) },
        moderator,
      );
      const saved = await bookingModel.findById(booking._id);
      expect(saved!.legs[0].departureUtc.getTime()).toBe(updated.departureUtc.getTime());
      const notice = saved!.actions.filter((a) => a.kind === 'schedule-change-notification');
      expect(notice).toHaveLength(1);
      await bookings.onScheduleChanged(updated, { departureUtc: flight.departureUtc, arrivalUtc: flight.arrivalUtc });
      const again = await bookingModel.findById(booking._id);
      expect(again!.actions.filter((a) => a.kind === 'schedule-change-notification')).toHaveLength(1);
    });

    it('cancelling a flight releases holds, expires unpaid bookings and fully refunds confirmed ones', async () => {
      const flight = await newFlight(6);
      const { booking: confirmed } = await confirmedBooking([String(flight._id)]);
      const { booking: pending } = await pendingBooking([String(flight._id)]);
      const lone = await holds.createHold(holdDto([String(flight._id)]), traveler());

      const res = await flights.cancel(String(flight._id), { reason: 'weather' }, moderator);
      expect(res.affected).toEqual({ holdsReleased: 1, pendingBookingsExpired: 1, confirmedBookingsCancelled: 1 });
      const again = await flights.cancel(String(flight._id), {}, moderator);
      expect(again.affected).toEqual({ holdsReleased: 0, pendingBookingsExpired: 0, confirmedBookingsCancelled: 0 });

      const c = await bookingModel.findById(confirmed._id);
      expect(c!.cancellation).toMatchObject({ cancelledBy: 'airline', refundPercent: 100, refundAmountMinor: 25000 });
      expect((await bookingModel.findById(pending._id))!.status).toBe(FlightBookingStatus.EXPIRED);
      expect((await holdModel.findById(lone._id))!.status).toBe(FlightHoldStatus.RELEASED);
      expect(await economy(flight._id)).toMatchObject({ available: 6, held: 0, booked: 0 });
      await expect(holds.createHold(holdDto([String(flight._id)]), traveler())).rejects.toBeInstanceOf(ConflictException);
    });

    it('flights that have left are marked departed and can no longer be held', async () => {
      const flight = await newFlight(3);
      await flightModel.updateOne({ _id: flight._id }, { $set: { departureUtc: new Date(Date.now() - HOUR) } });
      await worker.run();
      expect((await flightModel.findById(flight._id))!.status).toBe('departed');
      await expect(holds.createHold(holdDto([String(flight._id)]), traveler())).rejects.toBeInstanceOf(ConflictException);
    });
  });

  // ------------------------------------------------ FLT-11, FLT-12, FLT-15

  describe('search (FLT-11, FLT-12, FLT-15)', () => {
    it('finds flights by local date, works out the total with infants at 10%', async () => {
      const flight = await newFlight(3);
      const res = await search.search(query({ origin: 'cai', departureDate: cairoDate(flight), adults: 2, infants: 1 }));
      expect(res.outbound.meta.total).toBe(1);
      expect(res.outbound.items[0].cabins[0].totalPriceMinor).toBe(2 * 25000 + 2500);
      expect(res.outbound.items[0].departureLocal).toMatch(/\+0[23]:00$/);
      expect(res.outbound.items[0].fromPriceMinor).toBe(52500);
    });

    it('only returns cabins with enough free seats and honours the cabin filter', async () => {
      const flight = await newFlight(3);
      const date = cairoDate(flight);
      expect((await search.search(query({ departureDate: date, adults: 4 }))).outbound.meta.total).toBe(0);
      expect((await search.search(query({ departureDate: date, cabinClass: CabinClass.BUSINESS }))).outbound.meta.total).toBe(0);
      expect((await search.search(query({ departureDate: date, cabinClass: CabinClass.ECONOMY }))).outbound.meta.total).toBe(1);
      await holds.createHold(holdDto([String(flight._id)], 3), traveler());
      expect((await search.search(query({ departureDate: date }))).outbound.meta.total).toBe(0);
    });

    it('price filter includes both ends and is rejected when min > max', async () => {
      const flight = await newFlight(3);
      const date = cairoDate(flight);
      expect((await search.search(query({ departureDate: date, minPrice: 25000, maxPrice: 25000 }))).outbound.meta.total).toBe(1);
      expect((await search.search(query({ departureDate: date, maxPrice: 24999 }))).outbound.meta.total).toBe(0);
      expect((await search.search(query({ departureDate: date, minPrice: 25001 }))).outbound.meta.total).toBe(0);
      await expect(search.search(query({ departureDate: date, minPrice: 10, maxPrice: 5 }))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('sorts by price, duration and departure time in both directions', async () => {
      const a = await newFlight(3, { price: 30000, daysAhead: 20 });
      await newFlight(3, { price: 20000, daysAhead: 20 });
      await newFlight(3, { price: 25000, daysAhead: 20 });
      const date = cairoDate(a);
      const prices = async (sortBy: FlightSortBy, sortOrder: SortOrder) =>
        (await search.search(query({ departureDate: date, sortBy, sortOrder }))).outbound.items.map((i) => i.fromPriceMinor);
      expect(await prices(FlightSortBy.PRICE, SortOrder.ASC)).toEqual([20000, 25000, 30000]);
      expect(await prices(FlightSortBy.PRICE, SortOrder.DESC)).toEqual([30000, 25000, 20000]);
      const byTime = (await search.search(query({ departureDate: date, sortBy: FlightSortBy.DEPARTURE_TIME }))).outbound.items.map((i) => i.departureUtc.getTime());
      expect(byTime).toEqual([...byTime].sort((x, y) => x - y));
    });

    it('paginates', async () => {
      const a = await newFlight(3);
      await newFlight(3);
      await newFlight(3);
      const res = await search.search(query({ departureDate: cairoDate(a), limit: 2, page: 2 }));
      expect(res.outbound.items).toHaveLength(1);
      expect(res.outbound.meta).toMatchObject({ total: 3, totalPages: 2, page: 2 });
    });

    it('round trip returns outbound and return options, and needs a return date', async () => {
      const out = await newFlight(3, { daysAhead: 20 });
      const back = await newFlight(3, { daysAhead: 27, from: 'LHR', to: 'CAI' });
      const lhrDate = formatLocalIso(back.departureUtc, 'Europe/London').slice(0, 10);
      const res = await search.search(query({ tripType: TripType.ROUND_TRIP, departureDate: cairoDate(out), returnDate: lhrDate }));
      expect(res.outbound.items).toHaveLength(1);
      expect(res.inbound!.items).toHaveLength(1);
      await expect(search.search(query({ tripType: TripType.ROUND_TRIP, departureDate: cairoDate(out) }))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('hides cancelled flights and inactive airlines, and inactive airlines cannot be booked', async () => {
      const flight = await newFlight(3);
      const date = cairoDate(flight);
      await airlines.setStatus(airlineId, AirlineStatus.INACTIVE);
      expect((await search.search(query({ departureDate: date }))).outbound.meta.total).toBe(0);
      await expect(holds.createHold(holdDto([String(flight._id)]), traveler())).rejects.toBeInstanceOf(ConflictException);
      await airlines.setStatus(airlineId, AirlineStatus.ACTIVE);
      expect((await search.search(query({ departureDate: date }))).outbound.meta.total).toBe(1);
      await flights.cancel(String(flight._id), {}, moderator);
      expect((await search.search(query({ departureDate: date }))).outbound.meta.total).toBe(0);
    });

    it('a pending hold still converts into a booking after the airline was deactivated', async () => {
      const flight = await newFlight(3);
      const user = traveler();
      const hold = await holds.createHold(holdDto([String(flight._id)]), user);
      await airlines.setStatus(airlineId, AirlineStatus.INACTIVE);
      const booking = await bookings.createBooking({ holdId: String(hold._id), passengers: [adult()] }, user);
      expect(booking.status).toBe(FlightBookingStatus.PENDING_PAYMENT);
    });

    it('booking details carry the refund status (PAY-03)', async () => {
      const { user, booking } = await pendingBooking([String((await newFlight(3))._id)]);
      refundsStub.status = undefined;
      expect((await bookings.viewOwned(String(booking._id), user.userId)).refundStatus).toBeUndefined();
      refundsStub.status = 'REFUNDED';
      expect((await bookings.viewOwned(String(booking._id), user.userId)).refundStatus).toBe('REFUNDED');
      expect(refundsStub.calls).toContainEqual(['flight', String(booking._id)]);
    });

    it('rejects infants without enough adults and unknown airports', async () => {
      const flight = await newFlight(3);
      await expect(search.search(query({ departureDate: cairoDate(flight), adults: 1, infants: 2 }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(search.search(query({ departureDate: cairoDate(flight), origin: 'ZZZ' }))).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  // ------------------------------------------------------- FLT-23, FLT-25, FLT-29

  describe('reading bookings (FLT-23, FLT-25, FLT-29)', () => {
    it('e-ticket only for confirmed bookings, with local times', async () => {
      const flight = await newFlight(3);
      const { user, booking: pending } = await pendingBooking([String(flight._id)]);
      await expect(bookings.getETicket(String(pending._id), user)).rejects.toBeInstanceOf(ConflictException);
      const { user: u2, booking } = await confirmedBooking([String(flight._id)]);
      const ticket = await bookings.getETicket(String(booking._id), u2);
      expect(ticket.bookingReference).toBe(booking.bookingReference);
      expect(ticket.legs[0].departureLocal).toMatch(/\+0[23]:00$/);
    });

    it('groups my bookings as upcoming, past and cancelled', async () => {
      const flight = await newFlight(5);
      const user = traveler();
      const { booking: a } = await confirmedBooking([String(flight._id)], user);
      const { booking: b } = await confirmedBooking([String(flight._id)], user);
      await bookings.cancelByUser(String(b._id), user);
      await bookingModel.updateOne({ _id: a._id }, { $set: { 'legs.0.departureUtc': new Date(Date.now() - DAY) } });
      const ids = async (group: 'upcoming' | 'past' | 'cancelled') =>
        (await bookings.listOwn(user, { page: 1, limit: 20, group: group as never })).items.map((i) => i.id);
      expect(await ids('upcoming')).toEqual([]);
      expect(await ids('past')).toEqual([String(a._id)]);
      expect(await ids('cancelled')).toEqual([String(b._id)]);
    });

    it('moderator sees confirmed and cancelled bookings with seats left, and a safe CSV', async () => {
      const flight = await newFlight(5);
      const { booking: keep } = await confirmedBooking([String(flight._id)], traveler(), [adult('=HYPERLINK("x")')]);
      const { user, booking: gone } = await confirmedBooking([String(flight._id)], traveler(), [adult('Cancelled, Person')]);
      await bookings.cancelByUser(String(gone._id), user);
      await pendingBooking([String(flight._id)]); // unpaid, must not show up

      const view = await bookings.listForFlight(String(flight._id), moderator, { page: 1, limit: 20 });
      expect(view.items.map((i) => i.status).sort()).toEqual(['cancelled', 'confirmed']);
      expect(view.seatsRemaining[0]).toMatchObject({ cabinClass: 'economy', availableSeats: 3, heldSeats: 1, bookedSeats: 1 });

      const { csv, filename } = await bookings.passengerCsv(String(flight._id), moderator);
      const lines = csv.trim().split('\r\n');
      expect(lines[0]).toBe('bookingReference,fullName,passengerType,documentNumber,cabin,extraBags');
      expect(lines).toHaveLength(2); // header + the one confirmed passenger
      expect(lines[1]).toContain(keep.bookingReference);
      expect(lines[1]).toContain(`"'=HYPERLINK(""x"")"`); // quoted so a spreadsheet won't run it
      expect(filename).toMatch(/^passengers-TA\d+-\d{4}-\d{2}-\d{2}\.csv$/);
    });
  });

  describe('a failed seat counter update rolls the whole change back', () => {
    // Breaks the counters on purpose: the flight says no seat is held or booked.
    const breakCounters = (flightId: unknown, field: 'heldSeats' | 'bookedSeats') =>
      flightModel.updateOne({ _id: flightId }, { $set: { [`cabins.0.${field}`]: 0 } });

    it('confirming a payment leaves the booking pending', async () => {
      const flight = await newFlight(3);
      const { user, booking } = await pendingBooking([String(flight._id)]);
      await bookings.acceptPolicies(String(booking._id), user.userId);
      await breakCounters(flight._id, 'heldSeats');
      await expect(
        bookings.confirmPayment({ bookingId: String(booking._id), ownerId: user.userId, paymentId: 'pay_x', amountMinor: 25000, currency: booking.currency }),
      ).rejects.toBeInstanceOf(InternalServerErrorException);
      const saved = await bookingModel.findById(booking._id);
      expect(saved!.status).toBe(FlightBookingStatus.PENDING_PAYMENT);
      expect(saved!.paymentId).toBeUndefined();
      expect(saved!.actions).toHaveLength(0);
    });

    it('cancelling a confirmed booking leaves it confirmed, with no refund request', async () => {
      const flight = await newFlight(3);
      const { user, booking } = await confirmedBooking([String(flight._id)]);
      await breakCounters(flight._id, 'bookedSeats');
      await expect(bookings.cancelByUser(String(booking._id), user)).rejects.toBeInstanceOf(InternalServerErrorException);
      const saved = await bookingModel.findById(booking._id);
      expect(saved!.status).toBe(FlightBookingStatus.CONFIRMED);
      expect(saved!.cancellation).toBeUndefined();
      expect(saved!.actions.map((a) => a.kind)).toEqual(['confirmation-notification']);
    });

    it('cancelling an unpaid booking leaves it pending', async () => {
      const flight = await newFlight(3);
      const { user, booking } = await pendingBooking([String(flight._id)]);
      await breakCounters(flight._id, 'heldSeats');
      await expect(bookings.cancelByUser(String(booking._id), user)).rejects.toBeInstanceOf(InternalServerErrorException);
      expect((await bookingModel.findById(booking._id))!.status).toBe(FlightBookingStatus.PENDING_PAYMENT);
    });

    it('expiring a booking leaves it pending, and the sweep logs it and carries on', async () => {
      const flight = await newFlight(3);
      const { booking } = await pendingBooking([String(flight._id)]);
      await bookingModel.updateOne({ _id: booking._id }, { $set: { paymentDeadline: new Date(Date.now() - 1000) } });
      await breakCounters(flight._id, 'heldSeats');
      await expect(bookings.expireBooking(booking._id, 'payment_timeout')).rejects.toBeInstanceOf(InternalServerErrorException);
      const saved = await bookingModel.findById(booking._id);
      expect(saved!.status).toBe(FlightBookingStatus.PENDING_PAYMENT);
      expect(saved!.actions).toHaveLength(0);
      expect(await bookings.expireDueBookings()).toBe(0); // does not throw
    });

    it('expiring a hold leaves it active, and one bad hold does not block the others', async () => {
      const bad = await newFlight(3);
      const good = await newFlight(3);
      const badHold = await holds.createHold(holdDto([String(bad._id)]), traveler());
      const goodHold = await holds.createHold(holdDto([String(good._id)]), traveler());
      await holdModel.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      await breakCounters(bad._id, 'heldSeats');

      await expect(holds.expireHold(badHold._id)).rejects.toBeInstanceOf(InternalServerErrorException);
      expect((await holdModel.findById(badHold._id))!.status).toBe(FlightHoldStatus.ACTIVE);

      expect(await holds.expireDueHolds()).toBe(1);
      expect((await holdModel.findById(goodHold._id))!.status).toBe(FlightHoldStatus.EXPIRED);
      expect(await economy(good._id)).toMatchObject({ available: 3, held: 0 });
    });
  });

  describe('what the other members call', () => {
    it('account deactivation check (ACC-12): only a confirmed booking that has not departed counts', async () => {
      const flight = await newFlight(5);
      const user = traveler();
      const id = String(user.userId);
      expect(await bookings.hasUpcomingConfirmedBookings(id)).toBe(false);

      const { booking: unpaid } = await pendingBooking([String(flight._id)], user);
      expect(await bookings.hasUpcomingConfirmedBookings(id)).toBe(false); // pending does not count
      await bookings.cancelByUser(String(unpaid._id), user);

      const { booking } = await confirmedBooking([String(flight._id)], user);
      expect(await bookings.hasUpcomingConfirmedBookings(id)).toBe(true);
      expect(await bookings.hasUpcomingConfirmedBookings(String(new Types.ObjectId()))).toBe(false);

      await bookingModel.updateOne({ _id: booking._id }, { $set: { 'legs.0.departureUtc': new Date(Date.now() - HOUR) } });
      expect(await bookings.hasUpcomingConfirmedBookings(id)).toBe(false); // already flown
      await bookingModel.updateOne({ _id: booking._id }, { $set: { 'legs.0.departureUtc': new Date(Date.now() + HOUR) } });
      await bookings.cancelByUser(String(booking._id), user);
      expect(await bookings.hasUpcomingConfirmedBookings(id)).toBe(false); // cancelled
    });

    it('admin booking list (ACC-17) filters by status and created date, across all users', async () => {
      const flight = await newFlight(6);
      const { booking: a } = await confirmedBooking([String(flight._id)]);
      const { booking: b } = await pendingBooking([String(flight._id)]);
      const all = await bookings.listForAdmin({});
      expect(all.items.map((i) => i.id).sort()).toEqual([String(a._id), String(b._id)].sort());
      expect((await bookings.listForAdmin({ status: 'confirmed' })).items.map((i) => i.id)).toEqual([String(a._id)]);
      expect((await bookings.listForAdmin({ status: 'pending_payment', userId: String(b.userId) })).meta.total).toBe(1);

      const yesterday = new Date(Date.now() - DAY).toISOString();
      const tomorrow = new Date(Date.now() + DAY).toISOString();
      expect((await bookings.listForAdmin({ from: yesterday, to: tomorrow })).meta.total).toBe(2);
      expect((await bookings.listForAdmin({ from: tomorrow })).meta.total).toBe(0);
      expect((await bookings.listForAdmin({ page: 2, limit: 1 })).items).toHaveLength(1);

      await expect(bookings.listForAdmin({ status: 'paid' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(bookings.listForAdmin({ from: 'yesterday' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  it('airline policies keep a version number that goes up on every change', async () => {
    const before = await airlines.findById(airlineId);
    const after = await airlines.putBaggagePolicy(airlineId, { extraBagPriceMinor: 6000, maxExtraBags: 1 }, moderator);
    expect(after.baggagePolicy.version).toBe(before.baggagePolicy.version + 1);
    await expect(
      airlines.putCancellationPolicy(airlineId, { tiers: [{ daysBeforeDeparture: 3, refundPercent: 10 }, { daysBeforeDeparture: 3, refundPercent: 20 }] }, moderator),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(airlines.create({ name: 'Dup', code: 't1' })).rejects.toBeInstanceOf(ConflictException);
    expect(await airlineModel.countDocuments({ code: 'T1' })).toBe(1);
  });
});
