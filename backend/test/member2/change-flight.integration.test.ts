import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  NotImplementedException,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import type { TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { AirlinesService } from '../../src/airlines/airlines.service';
import { FlightBookingsService } from '../../src/flight-bookings/flight-bookings.service';
import { FlightHoldsService } from '../../src/flight-bookings/flight-holds.service';
import { FlightBooking } from '../../src/flight-bookings/schemas/flight-booking.schema';
import { FlightHold } from '../../src/flight-bookings/schemas/flight-hold.schema';
import { FlightSeat } from '../../src/flight-bookings/schemas/flight-seat.schema';
import { SeatSelectionService } from '../../src/flight-bookings/seat-selection.service';
import type { FlightActor } from '../../src/flights/flight-dependencies';
import { FlightsService } from '../../src/flights/flights.service';
import { CabinClass, Flight } from '../../src/flights/schemas/flight.schema';
import { formatLocalIso } from '../../src/flights/time';
import { Airport } from '../../src/reference/schemas/airport.schema';
import { createFlightModule, RecordingPort, startMongo, TestIdentity } from './member2-fixture';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('Change flight (FLT-27)', () => {
  let mongo: Awaited<ReturnType<typeof startMongo>>;
  let moduleRef: TestingModule;
  const identity = new TestIdentity();
  let airlines: AirlinesService;
  let flights: FlightsService;
  let holds: FlightHoldsService;
  let bookings: FlightBookingsService;
  let seats: SeatSelectionService;
  let bookingModel: Model<FlightBooking>;
  let seatModel: Model<FlightSeat>;
  let flightModel: Model<Flight>;
  let holdModel: Model<FlightHold>;
  let moderator: FlightActor;
  let airlineId: string;

  beforeAll(async () => {
    mongo = await startMongo();
    moduleRef = await createFlightModule(mongo.getUri('change_flight_test'), {
      identity,
      payments: new RecordingPort(),
      notifications: new RecordingPort(),
    });
    await moduleRef.init();
    airlines = moduleRef.get(AirlinesService);
    flights = moduleRef.get(FlightsService);
    holds = moduleRef.get(FlightHoldsService);
    bookings = moduleRef.get(FlightBookingsService);
    seats = moduleRef.get(SeatSelectionService);
    bookingModel = moduleRef.get(getModelToken(FlightBooking.name));
    seatModel = moduleRef.get(getModelToken(FlightSeat.name));
    flightModel = moduleRef.get(getModelToken(Flight.name));
    holdModel = moduleRef.get(getModelToken(FlightHold.name));
    await moduleRef.get<Model<Airport>>(getModelToken(Airport.name)).create([
      { iataCode: 'CAI', name: 'Cairo International', city: 'Cairo', country: 'Egypt', timezone: 'Africa/Cairo' },
      { iataCode: 'LHR', name: 'Heathrow', city: 'London', country: 'United Kingdom', timezone: 'Europe/London' },
      { iataCode: 'CDG', name: 'Charles de Gaulle', city: 'Paris', country: 'France', timezone: 'Europe/Paris' },
    ]);
  });

  afterAll(async () => {
    await moduleRef?.close();
    await mongo?.stop();
  });

  let airlineSeq = 0;
  beforeEach(async () => {
    await Promise.all([flightModel.deleteMany({}), holdModel.deleteMany({}), bookingModel.deleteMany({}), seatModel.deleteMany({})]);
    airlineSeq++;
    const airline = await airlines.create({ name: `Change Air ${airlineSeq}`, code: `C${airlineSeq}` });
    airlineId = String(airline._id);
    moderator = { userId: new Types.ObjectId(), role: 'airline_moderator' };
    identity.assignments.set(String(moderator.userId), airlineId);
    await airlines.putCancellationPolicy(airlineId, { tiers: [{ daysBeforeDeparture: 3, refundPercent: 50 }] }, moderator);
    await airlines.putBaggagePolicy(airlineId, { extraBagPriceMinor: 5000, maxExtraBags: 2 }, moderator);
  });

  const traveler = (): FlightActor => ({ userId: new Types.ObjectId(), role: 'traveler' });
  let seq = 700;
  let keySeq = 0;

  async function newFlight(opts: { seats?: number; price?: number; to?: string; cabin?: CabinClass } = {}) {
    const to = opts.to ?? 'LHR';
    const tz = (c: string) => ({ CAI: 'Africa/Cairo', LHR: 'Europe/London', CDG: 'Europe/Paris' })[c]!;
    const dep = new Date(Math.ceil((Date.now() + 20 * DAY) / HOUR) * HOUR);
    const arr = new Date(dep.getTime() + 5 * HOUR);
    const f = await flights.create(
      {
        airlineId,
        flightNumber: `CF${++seq}`,
        origin: 'CAI',
        destination: to,
        departureLocal: formatLocalIso(dep, tz('CAI')).slice(0, 16),
        arrivalLocal: formatLocalIso(arr, tz(to)).slice(0, 16),
      },
      moderator,
    );
    return flights.addCabin(
      String(f._id),
      { cabinClass: opts.cabin ?? CabinClass.ECONOMY, seats: opts.seats ?? 10, priceMinor: opts.price ?? 25000, freeBags: 1, maxBagKg: 23 },
      moderator,
    );
  }

  const adult = () => ({ fullName: 'Sara Hassan', dateOfBirth: new Date('1995-04-12'), documentNumber: 'A12345678' });

  async function confirmed(flightId: string, user = traveler(), cabinClass = CabinClass.ECONOMY) {
    const hold = await holds.createHold(
      { legs: [{ flightId, cabinClass }], passengers: { adults: 1, children: 0, infants: 0 }, idempotencyKey: `chg-key-${++keySeq}-${Date.now()}` },
      user,
    );
    const booking = await bookings.createBooking({ holdId: String(hold._id), passengers: [adult()] }, user);
    await bookings.acceptPolicies(String(booking._id), user.userId);
    const res = await bookings.confirmPayment({
      bookingId: String(booking._id),
      ownerId: user.userId,
      paymentId: 'pay_change',
      amountMinor: booking.totalPriceMinor,
      currency: booking.currency,
    });
    return { user, booking: res.booking };
  }

  const cabinOf = async (flightId: string) => {
    const f = await flightModel.findById(flightId);
    const c = f!.cabins[0];
    return { available: c.availableSeats, held: c.heldSeats, booked: c.bookedSeats };
  };

  it('equal fare swaps flights, moves seats and clears chosen seats', async () => {
    const a = await newFlight();
    const b = await newFlight();
    const { user, booking } = await confirmed(String(a._id));
    await seats.choose(String(booking._id), { passengerIndex: 0, seat: '1A' }, user);

    const res = await bookings.changeFlight(String(booking._id), String(b._id), user);

    expect(String(res.legs[0].flightId)).toBe(String(b._id));
    expect(res.legs[0].flightNumber).toBe(b.flightNumber);
    expect(res.totalPriceMinor).toBe(booking.totalPriceMinor);
    expect(res.actions.filter((x) => x.kind === 'refund-request')).toHaveLength(0);
    expect(await cabinOf(String(a._id))).toEqual({ available: 10, held: 0, booked: 0 });
    expect(await cabinOf(String(b._id))).toEqual({ available: 9, held: 0, booked: 1 });
    expect(await seatModel.countDocuments({ bookingId: booking._id })).toBe(0);
  });

  it('the new leg keeps the policies the user accepted, not the airline current ones', async () => {
    const a = await newFlight();
    const b = await newFlight();
    const { user, booking } = await confirmed(String(a._id));
    const before = booking.legs[0].policy;
    await airlines.putCancellationPolicy(airlineId, { tiers: [{ daysBeforeDeparture: 0, refundPercent: 10 }] }, moderator);

    const res = await bookings.changeFlight(String(booking._id), String(b._id), user);

    expect(res.legs[0].policy.cancellationVersion).toBe(before.cancellationVersion);
    expect(res.legs[0].policy.cancellationTiers.map((t) => t.refundPercent)).toEqual(
      before.cancellationTiers.map((t) => t.refundPercent),
    );
    expect(res.acceptedPolicy.cancellationVersions).toEqual([before.cancellationVersion]);
  });

  it('lower fare swaps and queues a refund of exactly the difference', async () => {
    const a = await newFlight({ price: 25000 });
    const b = await newFlight({ price: 20000 });
    const { user, booking } = await confirmed(String(a._id));

    const res = await bookings.changeFlight(String(booking._id), String(b._id), user);

    expect(res.totalPriceMinor).toBe(20000);
    expect(res.fareTotalMinor).toBe(20000);
    const refunds = res.actions.filter((x) => x.kind === 'refund-request');
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({ paymentId: 'pay_change', amountMinor: 5000, currency: booking.currency, status: 'pending' });
  });

  it('higher fare is refused with 501 and nothing changes', async () => {
    const a = await newFlight({ price: 25000 });
    const b = await newFlight({ price: 30000 });
    const { user, booking } = await confirmed(String(a._id));

    await expect(bookings.changeFlight(String(booking._id), String(b._id), user)).rejects.toBeInstanceOf(NotImplementedException);

    const fresh = await bookingModel.findById(booking._id);
    expect(String(fresh!.legs[0].flightId)).toBe(String(a._id));
    expect(fresh!.totalPriceMinor).toBe(25000);
    expect(await cabinOf(String(a._id))).toEqual({ available: 9, held: 0, booked: 1 });
    expect(await cabinOf(String(b._id))).toEqual({ available: 10, held: 0, booked: 0 });
  });

  it('no seats on the new flight -> 409 and the booking is unchanged', async () => {
    const a = await newFlight();
    const b = await newFlight({ seats: 1 });
    await confirmed(String(b._id));
    const { user, booking } = await confirmed(String(a._id));

    await expect(bookings.changeFlight(String(booking._id), String(b._id), user)).rejects.toBeInstanceOf(ConflictException);

    const fresh = await bookingModel.findById(booking._id);
    expect(String(fresh!.legs[0].flightId)).toBe(String(a._id));
    expect(await cabinOf(String(a._id))).toEqual({ available: 9, held: 0, booked: 1 });
    expect(await cabinOf(String(b._id))).toEqual({ available: 0, held: 0, booked: 1 });
  });

  it('different route or cabin -> 400', async () => {
    const a = await newFlight();
    const paris = await newFlight({ to: 'CDG' });
    const business = await newFlight({ cabin: CabinClass.BUSINESS });
    const { user, booking } = await confirmed(String(a._id));
    await expect(bookings.changeFlight(String(booking._id), String(paris._id), user)).rejects.toBeInstanceOf(BadRequestException);
    await expect(bookings.changeFlight(String(booking._id), String(business._id), user)).rejects.toBeInstanceOf(BadRequestException);
    expect(await cabinOf(String(paris._id))).toEqual({ available: 10, held: 0, booked: 0 });
  });

  it('a booking that is not confirmed -> 400', async () => {
    const a = await newFlight();
    const b = await newFlight();
    const user = traveler();
    const hold = await holds.createHold(
      { legs: [{ flightId: String(a._id), cabinClass: CabinClass.ECONOMY }], passengers: { adults: 1, children: 0, infants: 0 }, idempotencyKey: `chg-pend-${Date.now()}` },
      user,
    );
    const booking = await bookings.createBooking({ holdId: String(hold._id), passengers: [adult()] }, user);
    await expect(bookings.changeFlight(String(booking._id), String(b._id), user)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('non-owner -> 404', async () => {
    const a = await newFlight();
    const b = await newFlight();
    const { booking } = await confirmed(String(a._id));
    await expect(bookings.changeFlight(String(booking._id), String(b._id), traveler())).rejects.toBeInstanceOf(NotFoundException);
  });

  it('a repeated or parallel request moves once and refunds once', async () => {
    const a = await newFlight({ price: 25000 });
    const b = await newFlight({ price: 20000 });
    const { user, booking } = await confirmed(String(a._id));

    const results = await Promise.allSettled([
      bookings.changeFlight(String(booking._id), String(b._id), user),
      bookings.changeFlight(String(booking._id), String(b._id), user),
    ]);
    expect(results.some((r) => r.status === 'fulfilled')).toBe(true);
    const again = await bookings.changeFlight(String(booking._id), String(b._id), user);

    expect(String(again.legs[0].flightId)).toBe(String(b._id));
    expect(again.actions.filter((x) => x.kind === 'refund-request')).toHaveLength(1);
    expect(again.totalPriceMinor).toBe(20000);
    expect(await cabinOf(String(a._id))).toEqual({ available: 10, held: 0, booked: 0 });
    expect(await cabinOf(String(b._id))).toEqual({ available: 9, held: 0, booked: 1 });
  });

  it('another airline -> 400 so the accepted policies never change silently', async () => {
    const a = await newFlight();
    const { user, booking } = await confirmed(String(a._id));
    const other = await airlines.create({ name: `Other Air ${airlineSeq}`, code: `O${airlineSeq}` });
    const otherMod: FlightActor = { userId: new Types.ObjectId(), role: 'airline_moderator' };
    identity.assignments.set(String(otherMod.userId), String(other._id));
    const dep = new Date(Math.ceil((Date.now() + 21 * DAY) / HOUR) * HOUR);
    const f = await flights.create(
      {
        airlineId: String(other._id),
        flightNumber: `OF${++seq}`,
        origin: 'CAI',
        destination: 'LHR',
        departureLocal: formatLocalIso(dep, 'Africa/Cairo').slice(0, 16),
        arrivalLocal: formatLocalIso(new Date(dep.getTime() + 5 * HOUR), 'Europe/London').slice(0, 16),
      },
      otherMod,
    );
    const b = await flights.addCabin(
      String(f._id),
      { cabinClass: CabinClass.ECONOMY, seats: 5, priceMinor: 25000, freeBags: 1, maxBagKg: 23 },
      otherMod,
    );
    await expect(bookings.changeFlight(String(booking._id), String(b._id), user)).rejects.toBeInstanceOf(BadRequestException);
    expect(await cabinOf(String(b._id))).toEqual({ available: 5, held: 0, booked: 0 });
  });

  it('a new flight that already departed -> 409', async () => {
    const a = await newFlight();
    const b = await newFlight();
    const { user, booking } = await confirmed(String(a._id));
    await flightModel.updateOne({ _id: b._id }, { $set: { departureUtc: new Date(Date.now() - HOUR) } });
    await expect(bookings.changeFlight(String(booking._id), String(b._id), user)).rejects.toBeInstanceOf(ConflictException);
    expect(await cabinOf(String(b._id))).toEqual({ available: 10, held: 0, booked: 0 });
  });

  it('an old flight that already departed -> 409', async () => {
    const a = await newFlight();
    const b = await newFlight();
    const { user, booking } = await confirmed(String(a._id));
    await bookingModel.updateOne({ _id: booking._id }, { $set: { 'legs.0.departureUtc': new Date(Date.now() - HOUR) } });
    await expect(bookings.changeFlight(String(booking._id), String(b._id), user)).rejects.toBeInstanceOf(ConflictException);
  });

  it('lower fare on a booking with no payment id fails closed and changes nothing', async () => {
    const a = await newFlight({ price: 25000 });
    const b = await newFlight({ price: 20000 });
    const { user, booking } = await confirmed(String(a._id));
    await bookingModel.updateOne({ _id: booking._id }, { $unset: { paymentId: 1 } });
    await expect(bookings.changeFlight(String(booking._id), String(b._id), user)).rejects.toBeInstanceOf(ConflictException);
    const fresh = await bookingModel.findById(booking._id);
    expect(String(fresh!.legs[0].flightId)).toBe(String(a._id));
    expect(await cabinOf(String(b._id))).toEqual({ available: 10, held: 0, booked: 0 });
  });

  it('after change then cancel, the refund shown is the cancellation refund', async () => {
    const a = await newFlight({ price: 25000 });
    const b = await newFlight({ price: 20000 });
    const { user, booking } = await confirmed(String(a._id));
    await bookings.changeFlight(String(booking._id), String(b._id), user);
    await bookingModel.updateOne(
      { _id: booking._id, 'actions.kind': 'refund-request' },
      { $set: { 'actions.$.status': 'delivered' } },
    );
    const cancelled = await bookings.cancelByUser(String(booking._id), user);
    const view = FlightBookingsService.toResponse(cancelled);
    expect(cancelled.actions.filter((x) => x.kind === 'refund-request')).toHaveLength(2);
    expect(view.refund?.deliveryStatus).toBe('pending');
  });
});
