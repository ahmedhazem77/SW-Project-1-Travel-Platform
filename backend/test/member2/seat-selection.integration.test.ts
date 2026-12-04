import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import type { TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { AirlinesService } from '../../src/airlines/airlines.service';
import { FlightBookingsService } from '../../src/flight-bookings/flight-bookings.service';
import { FlightHoldsService } from '../../src/flight-bookings/flight-holds.service';
import { FlightSeat } from '../../src/flight-bookings/schemas/flight-seat.schema';
import { SeatSelectionService } from '../../src/flight-bookings/seat-selection.service';
import { FlightBooking } from '../../src/flight-bookings/schemas/flight-booking.schema';
import { FlightHold } from '../../src/flight-bookings/schemas/flight-hold.schema';
import type { FlightActor } from '../../src/flights/flight-dependencies';
import { FlightsService } from '../../src/flights/flights.service';
import { Airport } from '../../src/reference/schemas/airport.schema';
import { CabinClass, Flight } from '../../src/flights/schemas/flight.schema';
import { formatLocalIso } from '../../src/flights/time';
import { createFlightModule, RecordingPort, startMongo, TestIdentity } from './member2-fixture';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('Seat selection (FLT-28)', () => {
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
    moduleRef = await createFlightModule(mongo.getUri('seats_test'), {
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
    const airline = await airlines.create({ name: `Seat Air ${airlineSeq}`, code: `S${airlineSeq}` });
    airlineId = String(airline._id);
    moderator = { userId: new Types.ObjectId(), role: 'airline_moderator' };
    identity.assignments.set(String(moderator.userId), airlineId);
    await airlines.putCancellationPolicy(airlineId, { tiers: [{ daysBeforeDeparture: 3, refundPercent: 50 }] }, moderator);
    await airlines.putBaggagePolicy(airlineId, { extraBagPriceMinor: 5000, maxExtraBags: 2 }, moderator);
  });

  const traveler = (): FlightActor => ({ userId: new Types.ObjectId(), role: 'traveler' });
  let seq = 500;
  let keySeq = 0;

  async function newFlight(totalSeats: number, opts: { from?: string; to?: string; days?: number } = {}) {
    const from = opts.from ?? 'CAI';
    const to = opts.to ?? 'LHR';
    const tz = (c: string) => (c === 'CAI' ? 'Africa/Cairo' : 'Europe/London');
    const dep = new Date(Math.ceil((Date.now() + (opts.days ?? 20) * DAY) / HOUR) * HOUR);
    const arr = new Date(dep.getTime() + 5 * HOUR);
    const f = await flights.create(
      {
        airlineId,
        flightNumber: `SA${++seq}`,
        origin: from,
        destination: to,
        departureLocal: formatLocalIso(dep, tz(from)).slice(0, 16),
        arrivalLocal: formatLocalIso(arr, tz(to)).slice(0, 16),
      },
      moderator,
    );
    return flights.addCabin(
      String(f._id),
      { cabinClass: CabinClass.ECONOMY, seats: totalSeats, priceMinor: 25000, freeBags: 1, maxBagKg: 23 },
      moderator,
    );
  }

  const adult = (name = 'Sara Hassan') => ({ fullName: name, dateOfBirth: new Date('1995-04-12'), documentNumber: 'A12345678' });
  const infant = () => ({ fullName: 'Lina Hassan', dateOfBirth: new Date('2025-10-01'), documentNumber: 'I12345678' });

  async function pending(flightId: string, user = traveler(), people = [adult()]) {
    const counts = {
      adults: people.filter((p) => p.documentNumber[0] === 'A').length,
      children: 0,
      infants: people.filter((p) => p.documentNumber[0] === 'I').length,
    };
    const hold = await holds.createHold(
      { legs: [{ flightId, cabinClass: CabinClass.ECONOMY }], passengers: counts, idempotencyKey: `seat-key-${++keySeq}-${Date.now()}` },
      user,
    );
    const booking = await bookings.createBooking({ holdId: String(hold._id), passengers: people }, user);
    return { user, booking };
  }

  async function confirmed(flightId: string, user = traveler(), people = [adult()]) {
    const { booking } = await pending(flightId, user, people);
    await bookings.acceptPolicies(String(booking._id), user.userId);
    const res = await bookings.confirmPayment({
      bookingId: String(booking._id),
      ownerId: user.userId,
      paymentId: 'pay_seat',
      amountMinor: booking.totalPriceMinor,
      currency: booking.currency,
    });
    return { user, booking: res.booking };
  }

  const taken = async (flightId: string) =>
    (await seats.seatMap(flightId, CabinClass.ECONOMY)).seats.filter((s) => s.taken).map((s) => s.seat);

  it('map size equals cabin capacity and starts all free', async () => {
    const flight = await newFlight(20);
    const map = await seats.seatMap(String(flight._id), CabinClass.ECONOMY);
    expect(map.seats).toHaveLength(20);
    expect(map.seats.every((s) => !s.taken)).toBe(true);
  });

  it('rejects a cabin the flight does not have', async () => {
    const flight = await newFlight(6);
    await expect(seats.seatMap(String(flight._id), CabinClass.FIRST)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('lets the owner choose a free seat on a held booking and a confirmed one', async () => {
    const flight = await newFlight(12);
    const a = await pending(String(flight._id));
    const res = await seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '1A' }, a.user);
    expect(res.seats).toEqual([{ passengerIndex: 0, legIndex: 0, seat: '1A' }]);
    const b = await confirmed(String(flight._id));
    await seats.choose(String(b.booking._id), { passengerIndex: 0, seat: '1B' }, b.user);
    expect(await taken(String(flight._id))).toEqual(['1A', '1B']);
  });

  it('the same seat requested in parallel -> one success, one 409', async () => {
    const flight = await newFlight(12);
    const a = await pending(String(flight._id));
    const b = await pending(String(flight._id));
    const results = await Promise.allSettled([
      seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '2C' }, a.user),
      seats.choose(String(b.booking._id), { passengerIndex: 0, seat: '2C' }, b.user),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(failed).toHaveLength(1);
    expect(failed[0].reason).toBeInstanceOf(ConflictException);
    expect(await seatModel.countDocuments({ seat: '2C' })).toBe(1);
  });

  it('changing seat frees the old one; a failed change keeps the old one', async () => {
    const flight = await newFlight(12);
    const a = await pending(String(flight._id));
    const b = await pending(String(flight._id));
    await seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '1A' }, a.user);
    await seats.choose(String(b.booking._id), { passengerIndex: 0, seat: '1B' }, b.user);
    await seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '1C' }, a.user);
    expect(await taken(String(flight._id))).toEqual(['1B', '1C']);
    await expect(
      seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '1B' }, a.user),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(await taken(String(flight._id))).toEqual(['1B', '1C']);
  });

  it('non-owner 403; invalid seat, bad passenger index and infant 400', async () => {
    const flight = await newFlight(12);
    const a = await pending(String(flight._id), traveler(), [adult(), infant()]);
    const id = String(a.booking._id);
    await expect(seats.choose(id, { passengerIndex: 0, seat: '1A' }, traveler())).rejects.toBeInstanceOf(ForbiddenException);
    await expect(seats.choose(id, { passengerIndex: 0, seat: '9Z' }, a.user)).rejects.toBeInstanceOf(BadRequestException);
    await expect(seats.choose(id, { passengerIndex: 5, seat: '1A' }, a.user)).rejects.toBeInstanceOf(BadRequestException);
    await expect(seats.choose(id, { passengerIndex: 1, seat: '1A' }, a.user)).rejects.toBeInstanceOf(BadRequestException);
    expect(await seatModel.countDocuments()).toBe(0);
  });

  it('releases the seat when the booking expires', async () => {
    const flight = await newFlight(12);
    const a = await pending(String(flight._id));
    await seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '1A' }, a.user);
    await bookings.expireBooking(a.booking._id, 'payment_timeout');
    expect(await taken(String(flight._id))).toEqual([]);
    await expect(seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '1A' }, a.user)).rejects.toBeInstanceOf(ConflictException);
  });

  it('releases the seat when the user cancels (held and confirmed)', async () => {
    const flight = await newFlight(12);
    const a = await pending(String(flight._id));
    await seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '1A' }, a.user);
    await bookings.cancelByUser(String(a.booking._id), a.user);
    const b = await confirmed(String(flight._id));
    await seats.choose(String(b.booking._id), { passengerIndex: 0, seat: '1B' }, b.user);
    expect(await taken(String(flight._id))).toEqual(['1B']);
    await bookings.cancelByUser(String(b.booking._id), b.user);
    expect(await taken(String(flight._id))).toEqual([]);
  });

  it('releases seats when the airline cancels the flight', async () => {
    const flight = await newFlight(12);
    const a = await pending(String(flight._id));
    const b = await confirmed(String(flight._id));
    await seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '1A' }, a.user);
    await seats.choose(String(b.booking._id), { passengerIndex: 0, seat: '1B' }, b.user);
    await flights.cancel(String(flight._id), { reason: 'weather' }, moderator);
    expect(await seatModel.countDocuments()).toBe(0);
  });

  it('releaseForBooking is exported for the change-flight task and is idempotent', async () => {
    const flight = await newFlight(12);
    const a = await pending(String(flight._id));
    await seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '1A' }, a.user);
    await seats.releaseForBooking(a.booking._id);
    await seats.releaseForBooking(a.booking._id);
    expect(await taken(String(flight._id))).toEqual([]);
  });

  it('rejects a held booking past its deadline that was not swept yet', async () => {
    const flight = await newFlight(12);
    const a = await pending(String(flight._id));
    await bookingModel.updateOne({ _id: a.booking._id }, { $set: { paymentDeadline: new Date(Date.now() - 1000) } });
    await expect(seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '1A' }, a.user)).rejects.toBeInstanceOf(ConflictException);
    expect(await seatModel.countDocuments()).toBe(0);
  });

  it('rejects a flight that has departed', async () => {
    const flight = await newFlight(12);
    const a = await confirmed(String(flight._id));
    await bookingModel.updateOne({ _id: a.booking._id }, { $set: { 'legs.0.departureUtc': new Date(Date.now() - 1000) } });
    await expect(seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '1A' }, a.user)).rejects.toBeInstanceOf(ConflictException);
  });

  it('picks seats per leg on a round trip', async () => {
    const out = await newFlight(12);
    const back = await newFlight(12, { from: 'LHR', to: 'CAI', days: 27 });
    const user = traveler();
    const hold = await holds.createHold(
      {
        legs: [
          { flightId: String(out._id), cabinClass: CabinClass.ECONOMY },
          { flightId: String(back._id), cabinClass: CabinClass.ECONOMY },
        ],
        passengers: { adults: 1, children: 0, infants: 0 },
        idempotencyKey: `rt-key-${Date.now()}`,
      },
      user,
    );
    const booking = await bookings.createBooking({ holdId: String(hold._id), passengers: [adult()] }, user);
    const id = String(booking._id);
    await seats.choose(id, { passengerIndex: 0, seat: '1A' }, user);
    const res = await seats.choose(id, { passengerIndex: 0, seat: '2B', legIndex: 1 }, user);
    expect(res.seats).toEqual([
      { passengerIndex: 0, legIndex: 0, seat: '1A' },
      { passengerIndex: 0, legIndex: 1, seat: '2B' },
    ]);
    expect(await taken(String(out._id))).toEqual(['1A']);
    expect(await taken(String(back._id))).toEqual(['2B']);
    await expect(seats.choose(id, { passengerIndex: 0, seat: '1A', legIndex: 2 }, user)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('shows the user their seat on the e-ticket, the booking and the owner read', async () => {
    const flight = await newFlight(12);
    const a = await confirmed(String(flight._id));
    await seats.choose(String(a.booking._id), { passengerIndex: 0, seat: '2D' }, a.user);
    const ticket = await bookings.getETicket(String(a.booking._id), a.user);
    expect(ticket.seats).toEqual([{ passengerIndex: 0, legIndex: 0, seat: '2D' }]);
    expect((await seats.forOwner(String(a.booking._id), a.user)).seats).toHaveLength(1);
    await expect(seats.forOwner(String(a.booking._id), traveler())).rejects.toBeInstanceOf(ForbiddenException);
  });
});

