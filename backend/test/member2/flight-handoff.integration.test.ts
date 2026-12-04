/**
 * Contracts Member 1 can bind today (see "Member 1 handoff" in the integ/flights-auth PR):
 *   - FlightBookingsService.hasUpcomingConfirmedBookings(userId: string): Promise<boolean>
 *   - AirlinesService.findById(id): resolves for an airline of ANY status, rejects NotFoundException
 *     when it does not exist (there is no boolean "exists" yet)
 * Both are resolved the way a consumer under users/ or admin/ would, without importing the
 * flight modules: a lazy ModuleRef lookup on the running application.
 */
import { NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import { AirlinesService } from '../../src/airlines/airlines.service';
import { AirlineStatus } from '../../src/airlines/schemas/airline.schema';
import { ModeratorAssignmentsService } from '../../src/admin/moderator-assignments.service';
import { AppModule } from '../../src/app.module';
import { ProviderType } from '../../src/enums/provider-type.enum';
import { FlightBookingsService } from '../../src/flight-bookings/flight-bookings.service';
import { FlightHoldsService } from '../../src/flight-bookings/flight-holds.service';
import { FlightBooking } from '../../src/flight-bookings/schemas/flight-booking.schema';
import type { FlightActor } from '../../src/flights/flight-dependencies';
import { FlightsService } from '../../src/flights/flights.service';
import { Airport } from '../../src/reference/schemas/airport.schema';
import { CabinClass } from '../../src/flights/schemas/flight.schema';
import { formatLocalIso } from '../../src/flights/time';
import { startMongo } from './member2-fixture';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('Member 1 handoff: contracts available now', () => {
  let mongo: Awaited<ReturnType<typeof startMongo>>;
  let app: Awaited<ReturnType<ReturnType<typeof Test.createTestingModule>['compile']>>;
  let lazy: ModuleRef; // what a consumer would hold instead of importing the flight modules
  let bookingModel: Model<FlightBooking>;
  let airlineId: string;
  let moderator: FlightActor;
  let seq = 100;
  let keySeq = 0;

  beforeAll(async () => {
    mongo = await startMongo();
    Object.assign(process.env, {
      MONGODB_URI: mongo.getUri('flights_handoff'),
      JWT_ACCESS_SECRET: 'integration-test-secret',
      STRIPE_SECRET_KEY: 'sk_test_dummy_not_real', // StripeService needs a key to start; never called
    });
    app = await Test.createTestingModule({ imports: [AppModule] }).compile();
    await app.init();
    lazy = app.get(ModuleRef);
    bookingModel = app.get(getModelToken(FlightBooking.name));
    await app.get<Model<Airport>>(getModelToken(Airport.name)).create([
      { iataCode: 'CAI', name: 'Cairo International', city: 'Cairo', country: 'Egypt', timezone: 'Africa/Cairo' },
      { iataCode: 'LHR', name: 'Heathrow', city: 'London', country: 'United Kingdom', timezone: 'Europe/London' },
    ]);
    airlineId = String((await app.get(AirlinesService).create({ name: 'Hand Air', code: 'HA' }))._id);
    moderator = { userId: new Types.ObjectId(), role: 'airline_moderator' };
    await app.get(ModeratorAssignmentsService).create(String(moderator.userId), ProviderType.AIRLINE, airlineId);
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  async function confirmedBooking(daysAhead = 20) {
    const flights = app.get(FlightsService);
    const dep = new Date(Math.ceil((Date.now() + daysAhead * DAY) / HOUR) * HOUR);
    const created = await flights.create(
      {
        airlineId,
        flightNumber: `HA${++seq}`,
        origin: 'CAI',
        destination: 'LHR',
        departureLocal: formatLocalIso(dep, 'Africa/Cairo').slice(0, 16),
        arrivalLocal: formatLocalIso(new Date(dep.getTime() + 5 * HOUR), 'Europe/London').slice(0, 16),
      },
      moderator,
    );
    await flights.addCabin(String(created._id), { cabinClass: CabinClass.ECONOMY, seats: 3, priceMinor: 25000, freeBags: 1, maxBagKg: 23 }, moderator);
    const user: FlightActor = { userId: new Types.ObjectId(), role: 'traveler' };
    const hold = await app.get(FlightHoldsService).createHold(
      { legs: [{ flightId: String(created._id), cabinClass: CabinClass.ECONOMY }], passengers: { adults: 1, children: 0, infants: 0 }, idempotencyKey: `handoff-${++keySeq}-${Date.now()}` },
      user,
    );
    const bookings = app.get(FlightBookingsService);
    const booking = await bookings.createBooking(
      { holdId: String(hold._id), passengers: [{ fullName: 'Sara Hassan', dateOfBirth: new Date('1995-04-12'), documentNumber: 'A12345678' }] },
      user,
    );
    await bookings.acceptPolicies(String(booking._id), user.userId);
    const res = await bookings.confirmPayment({
      bookingId: String(booking._id),
      ownerId: user.userId,
      paymentId: 'pay_handoff',
      amountMinor: booking.totalPriceMinor,
      currency: booking.currency,
    });
    expect(res.disposition).toBe('confirmed');
    return { user, booking: res.booking };
  }

  describe('FlightBookingsService.hasUpcomingConfirmedBookings(userId: string): Promise<boolean>', () => {
    const upcoming = (userId: unknown) =>
      lazy.get(FlightBookingsService, { strict: false }).hasUpcomingConfirmedBookings(String(userId));

    it('is true for a confirmed booking with a leg that has not departed', async () => {
      const { user } = await confirmedBooking();
      expect(await upcoming(user.userId)).toBe(true);
    });

    it('is false for a user with no bookings, and for someone else\'s booking', async () => {
      const { user } = await confirmedBooking();
      expect(await upcoming(new Types.ObjectId())).toBe(false);
      expect(await upcoming(user.userId)).toBe(true); // unchanged for the owner
    });

    it('is false once the booking is cancelled', async () => {
      const { user, booking } = await confirmedBooking();
      await app.get(FlightBookingsService).cancelByUser(String(booking._id), user);
      expect(await upcoming(user.userId)).toBe(false);
    });

    it('is false for an unpaid (pending_payment) booking', async () => {
      const { user, booking } = await confirmedBooking();
      await bookingModel.updateOne({ _id: booking._id }, { $set: { status: 'pending_payment' } });
      expect(await upcoming(user.userId)).toBe(false);
    });

    it('is false when every leg has departed', async () => {
      const { user, booking } = await confirmedBooking();
      await bookingModel.updateOne({ _id: booking._id }, { $set: { 'legs.$[].departureUtc': new Date(Date.now() - HOUR) } });
      expect(await upcoming(user.userId)).toBe(false);
    });
  });

  describe('airline existence: AirlinesService.findById(id)', () => {
    const lookup = (id: string) => lazy.get(AirlinesService, { strict: false }).findById(id);

    it('resolves for an active airline', async () => {
      expect(String((await lookup(airlineId))._id)).toBe(airlineId);
    });

    it('resolves for an INACTIVE airline too, so deactivated airlines still "exist"', async () => {
      await app.get(AirlinesService).setStatus(airlineId, AirlineStatus.INACTIVE);
      try {
        expect((await lookup(airlineId)).status).toBe(AirlineStatus.INACTIVE);
      } finally {
        await app.get(AirlinesService).setStatus(airlineId, AirlineStatus.ACTIVE);
      }
    });

    it('rejects with NotFoundException for an id that is not an airline', async () => {
      await expect(lookup(new Types.ObjectId().toHexString())).rejects.toBeInstanceOf(NotFoundException);
    });

    it('findActiveById is NOT an existence check: it refuses an inactive airline with 409', async () => {
      const airlines = app.get(AirlinesService);
      await airlines.setStatus(airlineId, AirlineStatus.INACTIVE);
      try {
        await expect(airlines.findActiveById(airlineId)).rejects.toMatchObject({ status: 409 });
      } finally {
        await airlines.setStatus(airlineId, AirlineStatus.ACTIVE);
      }
    });
  });
});
