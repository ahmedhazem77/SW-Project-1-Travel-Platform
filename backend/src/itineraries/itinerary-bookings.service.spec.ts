import PDFDocument from 'pdfkit';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { jest } from '@jest/globals';
import { Types } from 'mongoose';

import { ItineraryBookingsService } from './itinerary-bookings.service';
import { ItineraryPdfService } from './itinerary-pdf.service';

describe('ItineraryBookingsService (ITN-27)', () => {
  const userId = new Types.ObjectId();
  const dayId = new Types.ObjectId();
  const bookingId = new Types.ObjectId();
  const itineraryId = new Types.ObjectId();

  const updateMock = jest.fn<(...a: unknown[]) => unknown>();
  const existsMock = jest.fn<(...a: unknown[]) => unknown>();
  const findOne = jest.fn<(...a: unknown[]) => Promise<unknown>>();
  const findOwned = jest.fn<(...a: unknown[]) => Promise<unknown>>();
  const hotelGet = jest.fn<(...a: unknown[]) => Promise<unknown>>();
  let service: ItineraryBookingsService;

  const dto = (type: 'flight' | 'hotel') => ({
    type,
    bookingId: String(bookingId),
    dayId: String(dayId),
  });
  const resolved = (v: unknown) => ({ exec: () => Promise.resolve(v) });

  beforeEach(() => {
    jest.resetAllMocks();
    findOne.mockResolvedValue({ _id: itineraryId, days: [{ _id: dayId }] });
    updateMock.mockReturnValue(resolved({ id: 'updated' }));
    service = new ItineraryBookingsService(
      { findOneAndUpdate: updateMock, exists: existsMock } as never,
      { findOne } as never,
      { findOwned } as never,
      { get: hotelGet } as never,
    );
  });

  const flight = {
    status: 'confirmed',
    bookingReference: 'FB1',
    totalPriceMinor: 25000,
    currency: 'USD',
    legs: [
      {
        flightNumber: 'MS1',
        origin: { iataCode: 'CAI' },
        destination: { iataCode: 'JFK' },
      },
    ],
  };
  const hotel = {
    id: String(bookingId),
    status: 'confirmed',
    reference: 'HB1',
    total: 90000,
    currency: 'EUR',
    checkIn: '2026-12-10',
    checkOut: '2026-12-12',
  };

  it('links an owned confirmed flight with a budget entry in booking currency', async () => {
    findOwned.mockResolvedValue(flight);
    await service.link(String(itineraryId), String(userId), dto('flight'));
    const [filter, update] = updateMock.mock.calls[0] as [
      Record<string, unknown>,
      { $push: Record<string, Record<string, unknown>> },
    ];
    expect(filter).toMatchObject({
      'days._id': dayId,
      'days.activities.bookingId': { $ne: bookingId },
    });
    expect(update.$push['days.$[d].budgets']).toMatchObject({
      category: 'local_transportation',
      amountMinor: 25000,
      currency: 'USD',
    });
    expect(update.$push['days.$[d].activities']).toMatchObject({
      bookingType: 'flight',
      bookingId,
    });
    expect(findOwned).toHaveBeenCalledWith(String(bookingId), userId);
  });

  it('links an owned confirmed hotel as accommodation, never with admin role', async () => {
    hotelGet.mockResolvedValue(hotel);
    await service.link(String(itineraryId), String(userId), dto('hotel'));
    const [, update] = updateMock.mock.calls[0] as [
      unknown,
      { $push: Record<string, Record<string, unknown>> },
    ];
    expect(update.$push['days.$[d].budgets']).toMatchObject({
      category: 'accommodation',
      amountMinor: 90000,
      currency: 'EUR',
    });
    expect(hotelGet).toHaveBeenCalledWith(
      { userId, role: 'traveler' },
      bookingId,
    );
  });

  it("rejects another user's booking", async () => {
    findOwned.mockRejectedValue(new NotFoundException());
    await expect(
      service.link(String(itineraryId), String(userId), dto('flight')),
    ).rejects.toBeInstanceOf(NotFoundException);
    hotelGet.mockRejectedValue(new ForbiddenException());
    await expect(
      service.link(String(itineraryId), String(userId), dto('hotel')),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("rejects another user's itinerary", async () => {
    findOne.mockRejectedValue(new ForbiddenException());
    await expect(
      service.link(String(itineraryId), String(userId), dto('flight')),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(findOwned).not.toHaveBeenCalled();
  });

  it('409 when the booking is already linked', async () => {
    findOwned.mockResolvedValue(flight);
    updateMock.mockReturnValue(resolved(null));
    existsMock.mockReturnValue(resolved({ _id: itineraryId }));
    await expect(
      service.link(String(itineraryId), String(userId), dto('flight')),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('404 when the update matches nothing and no link exists (day vanished)', async () => {
    findOwned.mockResolvedValue(flight);
    updateMock.mockReturnValue(resolved(null));
    existsMock.mockReturnValue(resolved(null));
    await expect(
      service.link(String(itineraryId), String(userId), dto('flight')),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects unconfirmed bookings and unknown days', async () => {
    findOwned.mockResolvedValue({ ...flight, status: 'pending_payment' });
    await expect(
      service.link(String(itineraryId), String(userId), dto('flight')),
    ).rejects.toBeInstanceOf(BadRequestException);
    findOne.mockResolvedValue({ _id: itineraryId, days: [] });
    await expect(
      service.link(String(itineraryId), String(userId), dto('flight')),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ItineraryPdfService (ITN-28)', () => {
  const budget = {
    currencies: [
      {
        currency: 'JPY',
        foodMinor: 1200,
        accommodationMinor: 0,
        localTransportationMinor: 0,
        activitiesMinor: 500,
        intercityTransportationMinor: 3000,
        totalMinor: 4700,
      },
      {
        currency: 'KWD',
        foodMinor: 1234,
        accommodationMinor: 0,
        localTransportationMinor: 0,
        activitiesMinor: 0,
        intercityTransportationMinor: 0,
        totalMinor: 1234,
      },
    ],
  };
  const make = (it: unknown) =>
    new ItineraryPdfService(
      { findOne: async () => it, calculateBudget: async () => budget } as never,
      { findCity: async () => ({ name: 'Cairo' }) } as never,
    );

  it('prints city, date, costs, transport and budget totals with currency digits', async () => {
    const lines: string[] = [];
    const spy = jest
      .spyOn(PDFDocument.prototype, 'text')
      .mockImplementation(function (this: unknown, t: unknown) {
        lines.push(String(t));
        return this as never;
      });
    try {
      await make({
        title: 'Trip',
        startDate: new Date('2026-12-10'),
        days: [
          {
            _id: 'd1',
            order: 2,
            cityId: 'c1',
            notes: '',
            activities: [
              { title: 'Museum', costMinor: 1500, costCurrency: 'JPY' },
            ],
            budgets: [],
          },
        ],
        transportCosts: [
          {
            dayId: 'd1',
            fromCityId: 'c1',
            toCityId: 'c2',
            mode: 'train',
            amountMinor: 3000,
            currency: 'JPY',
          },
        ],
      }).render('i', 'u');
    } finally {
      spy.mockRestore();
    }
    const out = lines.join('\n');
    expect(out).toContain('Day 2 - 2026-12-11 - Cairo');
    expect(out).toContain('Museum (1500 JPY)');
    expect(out).toContain('Transport: Cairo to Cairo by train 3000 JPY');
    expect(out).toContain('Total: 4700 JPY');
    expect(out).toContain('Total: 1.234 KWD');
  });

  it('renders a PDF, tolerating empty days and non-Latin text', async () => {
    const days = Array.from({ length: 60 }, (_, i) => ({
      order: i + 1,
      notes: i % 2 ? 'ملاحظات' : '',
      activities:
        i === 0
          ? [{ title: 'Museum 博物館', description: 'x', time: '10:00' }]
          : [],
      budgets:
        i === 0
          ? [{ category: 'food', amountMinor: 1250, currency: 'EUR' }]
          : [],
    }));
    const buf = await make({
      title: 'Trip',
      startDate: new Date('2026-12-10'),
      days,
      transportCosts: [],
    }).render('i', 'u');
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('propagates the ownership failure', async () => {
    const svc = new ItineraryPdfService(
      {
        findOne: async () => {
          throw new ForbiddenException();
        },
      } as never,
      {} as never,
    );
    await expect(svc.render('i', 'u')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
