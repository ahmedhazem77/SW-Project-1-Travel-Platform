import { BadRequestException, ConflictException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import type { TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { AirlinesService } from '../../src/airlines/airlines.service';
import { FlightActionsService } from '../../src/flight-bookings/flight-actions.service';
import { FlightBookingsService } from '../../src/flight-bookings/flight-bookings.service';
import { FlightChangesService } from '../../src/flight-bookings/flight-changes.service';
import { FlightHoldsService } from '../../src/flight-bookings/flight-holds.service';
import { FlightSeatsService } from '../../src/flight-bookings/flight-seats.service';
import { FlightWorker } from '../../src/flight-bookings/flight-worker';
import { FlightBooking, FlightBookingStatus } from '../../src/flight-bookings/schemas/flight-booking.schema';
import { FlightChange } from '../../src/flight-bookings/schemas/flight-change.schema';
import { FlightHold } from '../../src/flight-bookings/schemas/flight-hold.schema';
import { FlightSeat } from '../../src/flight-bookings/schemas/flight-seat.schema';
import type { FlightActor } from '../../src/flights/flight-dependencies';
import { FlightsService } from '../../src/flights/flights.service';
import { Airport } from '../../src/flights/schemas/airport.schema';
import { CabinClass, Flight, FlightDocument } from '../../src/flights/schemas/flight.schema';
import { formatLocalIso } from '../../src/flights/time';
import { createFlightModule, RecordingPort, startMongo, TestIdentity } from './member2-fixture';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('FLT-28 seat selection and FLT-27 change flight (in-memory MongoDB replica set)', () => {
  let mongo: Awaited<ReturnType<typeof startMongo>>;
  let moduleRef: TestingModule;
  const identity = new TestIdentity();
  const payments = new RecordingPort();
  const notifications = new RecordingPort();

  let airlines: AirlinesService;
  let flights: FlightsService;
  let holds: FlightHoldsService;
  let bookings: FlightBookingsService;
  let seats: FlightSeatsService;
  let changes: FlightChangesService;
  let actions: FlightActionsService;
  let worker: FlightWorker;
  let flightModel: Model<Flight>;
  let holdModel: Model<FlightHold>;
  let bookingModel: Model<FlightBooking>;
  let changeModel: Model<FlightChange>;
  let seatModel: Model<FlightSeat>;
  let airlineId: string;
  let moderator: FlightActor;

  beforeAll(async () => {
    mongo = await startMongo();
    moduleRef = await createFlightModule(mongo.getUri('flights_seats_test'), { identity, payments, notifications });
    await moduleRef.init();
    airlines = moduleRef.get(AirlinesService);
    flights = moduleRef.get(FlightsService);
    holds = moduleRef.get(FlightHoldsService);
    bookings = moduleRef.get(FlightBookingsService);
    seats = moduleRef.get(FlightSeatsService);
    changes = moduleRef.get(FlightChangesService);
    actions = moduleRef.get(FlightActionsService);
    worker = moduleRef.get(FlightWorker);
    flightModel = moduleRef.get(getModelToken(Flight.name));
    holdModel = moduleRef.get(getModelToken(FlightHold.name));
    bookingModel = moduleRef.get(getModelToken(FlightBooking.name));
    changeModel = moduleRef.get(getModelToken(FlightChange.name));
    seatModel = moduleRef.get(getModelToken(FlightSeat.name));
    await moduleRef.get<Model<Airport>>(getModelToken(Airport.name)).create([
      { iataCode: 'CAI', name: 'Cairo International', city: 'Cairo', country: 'Egypt', timezone: 'Africa/Cairo' },
      { iataCode: 'LHR', name: 'Heathrow', city: 'London', country: 'United Kingdom', timezone: 'Europe/London' },
      { iataCode: 'DXB', name: 'Dubai', city: 'Dubai', country: 'UAE', timezone: 'Asia/Dubai' },
    ]);
  });

  afterAll(async () => {
    await moduleRef?.close();
    await mongo?.stop();
  });

  let airlineSeq = 0;
  beforeEach(async () => {
    await Promise.all([
      flightModel.deleteMany({}),
      holdModel.deleteMany({}),
      bookingModel.deleteMany({}),
      changeModel.deleteMany({}),
      seatModel.deleteMany({}),
    ]);
    payments.delivered = [];
    notifications.delivered = [];
    airlineSeq++;
    const airline = await airlines.create({ name: `Seat Air ${airlineSeq}`, code: `S${airlineSeq}` });
    airlineId = String(airline._id);
    moderator = { userId: new Types.ObjectId(), role: 'airline_moderator' };
    identity.assignments.set(String(moderator.userId), airlineId);
    await airlines.putCancellationPolicy(airlineId, { tiers: [{ daysBeforeDeparture: 14, refundPercent: 90 }] }, moderator);
    await airlines.putBaggagePolicy(airlineId, { extraBagPriceMinor: 5000, maxExtraBags: 2 }, moderator);
  });

  const traveler = (): FlightActor => ({ userId: new Types.ObjectId(), role: 'traveler' });
  let flightSeq = 100;
  let keySeq = 0;

  async function newFlight(
    totalSeats: number,
    opts: { daysAhead?: number; price?: number; to?: string; cabin?: CabinClass } = {},
  ): Promise<FlightDocument> {
    const to = opts.to ?? 'LHR';
    const tz = to === 'LHR' ? 'Europe/London' : 'Asia/Dubai';
    const dep = new Date(Math.ceil((Date.now() + (opts.daysAhead ?? 20) * DAY) / HOUR) * HOUR);
    const arr = new Date(dep.getTime() + 5 * HOUR);
    const created = await flights.create(
      {
        airlineId,
        flightNumber: `SA${++flightSeq}`,
        origin: 'CAI',
        destination: to,
        departureLocal: formatLocalIso(dep, 'Africa/Cairo').slice(0, 16),
        arrivalLocal: formatLocalIso(arr, tz).slice(0, 16),
      },
      moderator,
    );
    return flights.addCabin(
      String(created._id),
      { cabinClass: opts.cabin ?? CabinClass.ECONOMY, seats: totalSeats, priceMinor: opts.price ?? 25000, freeBags: 1, maxBagKg: 23 },
      moderator,
    );
  }

  const adult = (name = 'Sara Hassan') => ({ fullName: name, dateOfBirth: new Date('1995-04-12'), documentNumber: 'A12345678' });
  const infant = () => ({ fullName: 'Lina Hassan', dateOfBirth: new Date('2025-10-01'), documentNumber: 'I12345678' });

  async function pending(flightId: string, user = traveler(), people = [adult()], seatsWanted?: { passengerIndex: number; legIndex: number; seat: string }[]) {
    const counts = { adults: people.filter((p) => p.documentNumber[0] === 'A').length, children: 0, infants: people.filter((p) => p.documentNumber[0] === 'I').length };
    const hold = await holds.createHold(
      { legs: [{ flightId, cabinClass: CabinClass.ECONOMY }], passengers: counts, idempotencyKey: `k-${++keySeq}-${Date.now()}` },
      user,
    );
    const booking = await bookings.createBooking({ holdId: String(hold._id), passengers: people, seats: seatsWanted }, user);
    return { user, booking };
  }

  async function confirmed(flightId: string, user = traveler(), people = [adult()]) {
    const { booking } = await pending(flightId, user, people);
    await bookings.acceptPolicies(String(booking._id), user.userId);
    const res = await bookings.confirmPayment({
      bookingId: String(booking._id),
      ownerId: user.userId,
      paymentId: 'pay_1',
      amountMinor: booking.totalPriceMinor,
      currency: booking.currency,
    });
    return { user, booking: res.booking };
  }

  async function counts(flightId: unknown) {
    const c = (await flightModel.findById(flightId).lean())!.cabins[0];
    return { available: c.availableSeats, held: c.heldSeats, booked: c.bookedSeats };
  }

  describe('FLT-28 seats', () => {
    it('shows a seat map per cabin, row by row, with taken seats', async () => {
      const f = await newFlight(13);
      const { booking } = await pending(String(f._id), traveler(), [adult()], [{ passengerIndex: 0, legIndex: 0, seat: '1B' }]);
      const map = await seats.seatMap(String(f._id), CabinClass.ECONOMY);
      expect(map.columns).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
      expect(map.seats).toHaveLength(13);
      expect(map.seats[1]).toEqual({ seat: '1B', status: 'taken' });
      expect(map.seats[12].seat).toBe('3A');
      expect(booking.seats.map((s) => s.seat)).toEqual(['1B']);
    });

    it('assigns a seat with the booking, and rejects a taken seat, a missing seat and an infant', async () => {
      const f = await newFlight(20);
      await pending(String(f._id), traveler(), [adult()], [{ passengerIndex: 0, legIndex: 0, seat: '2C' }]);
      await expect(pending(String(f._id), traveler(), [adult()], [{ passengerIndex: 0, legIndex: 0, seat: '2C' }])).rejects.toBeInstanceOf(ConflictException);
      // the failed booking left nothing behind
      expect(await bookingModel.countDocuments({})).toBe(1);
      await expect(pending(String(f._id), traveler(), [adult()], [{ passengerIndex: 0, legIndex: 0, seat: '9A' }])).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        pending(String(f._id), traveler(), [adult(), infant()], [{ passengerIndex: 1, legIndex: 0, seat: '1A' }]),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('never gives one seat to two bookings, even at the same moment', async () => {
      const f = await newFlight(30);
      const made = await Promise.all(Array.from({ length: 6 }, () => pending(String(f._id))));
      const results = await Promise.allSettled(
        made.map(({ booking }) => seats.setSeat(booking, { passengerIndex: 0, legIndex: 0, seat: '4D' })),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((r) => r.status === 'rejected').every((r) => (r as PromiseRejectedResult).reason instanceof ConflictException)).toBe(true);
      expect(await seatModel.countDocuments({ seat: '4D' })).toBe(1);
    });

    it('moves a seat, frees the old one and gives it back on null', async () => {
      const f = await newFlight(30);
      const { booking } = await pending(String(f._id));
      let b = await seats.setSeat(booking, { passengerIndex: 0, legIndex: 0, seat: '1A' });
      b = await seats.setSeat(b, { passengerIndex: 0, legIndex: 0, seat: '1B' });
      expect(b.seats.map((s) => s.seat)).toEqual(['1B']);
      expect((await seats.seatMap(String(f._id), CabinClass.ECONOMY)).seats.filter((s) => s.status === 'taken').map((s) => s.seat)).toEqual(['1B']);
      b = await seats.setSeat(b, { passengerIndex: 0, legIndex: 0, seat: null });
      expect(b.seats).toHaveLength(0);
      expect(await seatModel.countDocuments({})).toBe(0);
    });

    it('frees seats when a booking expires or is cancelled', async () => {
      const f = await newFlight(30);
      const { booking } = await pending(String(f._id), traveler(), [adult()], [{ passengerIndex: 0, legIndex: 0, seat: '5A' }]);
      await bookings.expireBooking(booking._id, 'payment_timeout');
      expect(await seatModel.countDocuments({})).toBe(0);
      await expect(seats.setSeat((await bookingModel.findById(booking._id))!, { passengerIndex: 0, legIndex: 0, seat: '5A' })).rejects.toBeInstanceOf(ConflictException);

      const c = await confirmed(String(f._id));
      await seats.setSeat(c.booking, { passengerIndex: 0, legIndex: 0, seat: '5A' });
      await bookings.cancelByUser(String(c.booking._id), c.user);
      expect(await seatModel.countDocuments({})).toBe(0);
    });
  });

  describe('FLT-27 change flight', () => {
    it('moves to a cheaper flight at once, refunds the difference and moves the seats', async () => {
      const a = await newFlight(10, { price: 30000 });
      const b = await newFlight(10, { price: 20000, daysAhead: 25 });
      const { user, booking } = await confirmed(String(a._id));
      await seats.setSeat(booking, { passengerIndex: 0, legIndex: 0, seat: '1A' });

      const res = await changes.change(String(booking._id), user, { legIndex: 0, newFlightId: String(b._id) });
      expect(res.change.status).toBe('applied');
      expect(res.change.differenceMinor).toBe(-10000);
      expect(res.booking.legs[0].flightId).toEqual(b._id);
      expect(res.booking.legs[0].fareMinor).toBe(20000);
      expect(res.booking.totalPriceMinor).toBe(20000);
      expect(res.booking.fareTotalMinor).toBe(20000);
      expect(res.booking.seats).toHaveLength(0);
      expect(res.booking.changes[0].fromLeg.flightNumber).toBe(a.flightNumber);
      expect(await counts(a._id)).toEqual({ available: 10, held: 0, booked: 0 });
      expect(await counts(b._id)).toEqual({ available: 9, held: 0, booked: 1 });
      expect(await seatModel.countDocuments({})).toBe(0);

      await actions.deliverPending();
      const refund = payments.delivered.find((x) => x.kind === 'refund-request')!;
      expect(refund).toMatchObject({ bookingId: String(booking._id), paymentId: 'pay_1', amountMinor: 10000 });
      expect(notifications.delivered.some((x) => x.kind === 'change-notification')).toBe(true);
    });

    it('holds the seats for a dearer flight until the difference is paid, then applies it', async () => {
      const a = await newFlight(10, { price: 20000 });
      const b = await newFlight(10, { price: 30000, daysAhead: 25 });
      const { user, booking } = await confirmed(String(a._id));

      const res = await changes.change(String(booking._id), user, { legIndex: 0, newFlightId: String(b._id) });
      expect(res.change.status).toBe('pending_payment');
      expect(res.change.differenceMinor).toBe(10000);
      expect(res.booking.legs[0].flightId).toEqual(a._id);
      expect(await counts(b._id)).toEqual({ available: 9, held: 1, booked: 0 });

      const id = String(res.change._id);
      await expect(changes.getPayable(id, user.userId)).rejects.toThrow('Accept');
      await changes.acceptPolicies(id, user.userId);
      expect(await changes.getPayable(id, user.userId)).toMatchObject({ amountMinor: 10000, bookingId: id });
      await expect(changes.confirmPayment({ bookingId: id, ownerId: user.userId, paymentId: 'pay_2', amountMinor: 9999, currency: 'USD' })).rejects.toBeInstanceOf(ConflictException);

      const paid = { bookingId: id, ownerId: user.userId, paymentId: 'pay_2', amountMinor: 10000, currency: 'USD' };
      expect(await changes.confirmPayment(paid)).toBe('confirmed');
      expect(await changes.confirmPayment(paid)).toBe('already-confirmed');
      const after = (await bookingModel.findById(booking._id))!;
      expect(after.legs[0].flightId).toEqual(b._id);
      expect(after.totalPriceMinor).toBe(30000);
      expect(after.status).toBe(FlightBookingStatus.CONFIRMED);
      expect(await counts(a._id)).toEqual({ available: 10, held: 0, booked: 0 });
      expect(await counts(b._id)).toEqual({ available: 9, held: 0, booked: 1 });

      // cancelling later refunds 90% of 30000 across both payments, newest first
      await bookings.cancelByUser(String(booking._id), user);
      await actions.deliverPending();
      const refunds = payments.delivered.filter((x) => x.kind === 'refund-request');
      expect(refunds.map((r) => [r.paymentId, r.bookingId, r.amountMinor])).toEqual([
        ['pay_2', id, 10000],
        ['pay_1', String(booking._id), 17000],
      ]);
    });

    it('lets an unpaid change lapse and gives the held seats back', async () => {
      const a = await newFlight(10, { price: 20000 });
      const b = await newFlight(10, { price: 30000, daysAhead: 25 });
      const { user, booking } = await confirmed(String(a._id));
      const res = await changes.change(String(booking._id), user, { legIndex: 0, newFlightId: String(b._id) });
      await expect(changes.change(String(booking._id), user, { legIndex: 0, newFlightId: String(b._id) })).rejects.toBeInstanceOf(ConflictException);
      await changeModel.updateOne({ _id: res.change._id }, { paymentDeadline: new Date(Date.now() - 1000) });
      await worker.run();
      expect(await counts(b._id)).toEqual({ available: 10, held: 0, booked: 0 });
      const id = String(res.change._id);
      expect(
        await changes.confirmPayment({ bookingId: id, ownerId: user.userId, paymentId: 'pay_9', amountMinor: 10000, currency: 'USD' }),
      ).toBe('late-payment-requires-compensation');
      expect((await bookingModel.findById(booking._id))!.legs[0].flightId).toEqual(a._id);
    });

    it('abandons a pending change and frees the seats', async () => {
      const a = await newFlight(10, { price: 20000 });
      const b = await newFlight(10, { price: 30000, daysAhead: 25 });
      const { user, booking } = await confirmed(String(a._id));
      await changes.change(String(booking._id), user, { legIndex: 0, newFlightId: String(b._id) });
      await changes.abandon(String(booking._id), user);
      expect(await counts(b._id)).toEqual({ available: 10, held: 0, booked: 0 });
      await expect(changes.abandon(String(booking._id), user)).rejects.toThrow('No change');
    });

    it('only changes confirmed bookings to the same route and cabin with free seats', async () => {
      const a = await newFlight(10);
      const dubai = await newFlight(10, { to: 'DXB' });
      const full = await newFlight(1, { daysAhead: 26 });
      const business = await newFlight(10, { daysAhead: 27, cabin: CabinClass.BUSINESS });
      const two = [adult(), adult('Omar Hassan')];
      const { user, booking } = await confirmed(String(a._id), traveler(), two);
      const go = (id: string) => changes.change(String(booking._id), user, { legIndex: 0, newFlightId: id });

      await expect(go(String(dubai._id))).rejects.toThrow('same route');
      await expect(go(String(business._id))).rejects.toThrow('no economy');
      await expect(go(String(full._id))).rejects.toThrow('free seats');
      await expect(go(String(a._id))).rejects.toThrow('already on this flight');

      const unpaid = await pending(String(a._id));
      await expect(changes.change(String(unpaid.booking._id), unpaid.user, { legIndex: 0, newFlightId: String(full._id) })).rejects.toThrow('confirmed');
    });

    it('lists same-route alternatives with their price difference', async () => {
      const a = await newFlight(10, { price: 20000 });
      const b = await newFlight(10, { price: 26000 });
      await newFlight(10, { to: 'DXB' });
      const { user, booking } = await confirmed(String(a._id));
      const date = formatLocalIso(a.departureUtc, 'Africa/Cairo').slice(0, 10);
      const { items } = await changes.options(String(booking._id), user, { legIndex: 0, date });
      expect(items.map((i) => [i.flightId, i.differenceMinor])).toEqual([[String(b._id), 6000]]);
    });
  });
});
