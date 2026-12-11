import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { jest } from '@jest/globals';

import { ItineraryBookingsService } from './itinerary-bookings.service';
import { ItinerariesService } from './itineraries.service';
import { renderItineraryPdf } from './itinerary-pdf';

const userId = new Types.ObjectId().toString();
const itineraryId = new Types.ObjectId();
const dayId = new Types.ObjectId();
const bookingId = new Types.ObjectId().toString();

function build(opts: {
  flight?: unknown;
  flightError?: Error;
  hotel?: unknown;
  hotelError?: Error;
  matched?: number;
}) {
  const updateOne = jest
    .fn<(...a: unknown[]) => Promise<unknown>>()
    .mockResolvedValue({ matchedCount: opts.matched ?? 1, modifiedCount: 1 });
  const itinerary = {
    _id: itineraryId,
    days: [{ _id: dayId }],
    linkedBookings: [],
  };
  const itineraries = {
    findOne: jest.fn<(...a: unknown[]) => Promise<unknown>>().mockResolvedValue(itinerary),
  };
  const flightBookings = {
    findOwned: jest.fn<(...a: unknown[]) => Promise<unknown>>().mockImplementation(async () => {
      if (opts.flightError) throw opts.flightError;
      return opts.flight;
    }),
  };
  const hotelBookings = {
    get: jest.fn<(...a: unknown[]) => Promise<unknown>>().mockImplementation(async () => {
      if (opts.hotelError) throw opts.hotelError;
      return opts.hotel;
    }),
  };
  const service = new ItineraryBookingsService(
    { updateOne } as never,
    itineraries as never,
    flightBookings as never,
    hotelBookings as never,
  );
  return { service, updateOne, itineraries };
}

const confirmedFlight = {
  status: 'confirmed',
  bookingReference: 'FLT123',
  totalPriceMinor: 25000,
  currency: 'USD',
  legs: [
    {
      flightNumber: 'MS100',
      origin: { iataCode: 'CAI' },
      destination: { iataCode: 'LHR' },
    },
  ],
};
const confirmedHotel = {
  status: 'confirmed',
  reference: 'HTL1',
  total: 30000,
  currency: 'USD',
  checkIn: '2026-12-20',
  checkOut: '2026-12-22',
  terms: { hotelName: 'Nile View' },
};

describe('ItineraryBookingsService (ITN-27)', () => {
  it('links a confirmed flight with a price snapshot', async () => {
    const { service, updateOne } = build({ flight: confirmedFlight });
    await service.link(itineraryId.toString(), userId, {
      kind: 'flight',
      bookingId,
      dayId: dayId.toString(),
    });
    const update = updateOne.mock.calls[0][1] as {
      $push: { linkedBookings: Record<string, unknown> };
    };
    expect(update.$push.linkedBookings).toMatchObject({
      kind: 'flight',
      label: 'Flight MS100 CAI-LHR',
      reference: 'FLT123',
      amountMinor: 25000,
      currency: 'USD',
    });
  });

  it('links a confirmed hotel booking', async () => {
    const { service, updateOne } = build({ hotel: confirmedHotel });
    await service.link(itineraryId.toString(), userId, {
      kind: 'hotel',
      bookingId,
      dayId: dayId.toString(),
    });
    const update = updateOne.mock.calls[0][1] as {
      $push: { linkedBookings: Record<string, unknown> };
    };
    expect(update.$push.linkedBookings).toMatchObject({
      kind: 'hotel',
      amountMinor: 30000,
    });
  });

  it('rejects unconfirmed bookings', async () => {
    const { service } = build({ flight: { ...confirmedFlight, status: 'pending_payment' } });
    await expect(
      service.link(itineraryId.toString(), userId, {
        kind: 'flight',
        bookingId,
        dayId: dayId.toString(),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('hides a booking of another user as not found', async () => {
    const hotel = build({ hotelError: new ForbiddenException() });
    await expect(
      hotel.service.link(itineraryId.toString(), userId, {
        kind: 'hotel',
        bookingId,
        dayId: dayId.toString(),
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    const flight = build({ flightError: new NotFoundException() });
    await expect(
      flight.service.link(itineraryId.toString(), userId, {
        kind: 'flight',
        bookingId,
        dayId: dayId.toString(),
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects an unknown day and a duplicate link', async () => {
    const { service } = build({ flight: confirmedFlight });
    await expect(
      service.link(itineraryId.toString(), userId, {
        kind: 'flight',
        bookingId,
        dayId: new Types.ObjectId().toString(),
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    const dup = build({ flight: confirmedFlight, matched: 0 });
    await expect(
      dup.service.link(itineraryId.toString(), userId, {
        kind: 'flight',
        bookingId,
        dayId: dayId.toString(),
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('only the owner can use it (ownership check is findOne)', async () => {
    const { service, itineraries } = build({ flight: confirmedFlight });
    itineraries.findOne.mockRejectedValue(new ForbiddenException());
    await expect(service.list(itineraryId.toString(), userId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});

describe('budget feed (ITN-27)', () => {
  it('counts hotels as accommodation and flights as intercity transport, per day', async () => {
    const itinerary = {
      days: [{ _id: dayId, order: 1, activities: [], budgets: [] }],
      transportCosts: [],
      linkedBookings: [
        { kind: 'hotel', dayId, amountMinor: 30000, currency: 'USD' },
        { kind: 'flight', dayId, amountMinor: 25000, currency: 'USD' },
      ],
    };
    const service = new ItinerariesService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const budget = (
      service as unknown as {
        summarizeBudget(i: unknown, id: string): {
          currencies: Array<Record<string, number | string>>;
          days: Array<{ currencies: Array<Record<string, number | string>> }>;
        };
      }
    ).summarizeBudget(itinerary, 'x');
    expect(budget.currencies[0]).toMatchObject({
      currency: 'USD',
      accommodationMinor: 30000,
      intercityTransportationMinor: 25000,
      totalMinor: 55000,
    });
    expect(budget.days[0].currencies[0].totalMinor).toBe(55000);
  });
});

describe('renderItineraryPdf (ITN-28)', () => {
  it('produces a PDF document', async () => {
    const pdf = await renderItineraryPdf({
      title: 'Trip',
      startDate: '2026-12-20',
      days: [
        {
          order: 1,
          date: '2026-12-20',
          city: 'Cairo',
          notes: 'Arrive',
          activities: [{ title: 'Pyramids', cost: '10.00 USD' }],
          bookings: [{ kind: 'Hotel', label: 'Nile View', price: '300.00 USD' }],
        },
      ],
      budget: { lines: ['Food: 0.00 USD'], total: '310.00 USD' },
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(500);
  });
});
