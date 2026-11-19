
import { ForbiddenException, BadRequestException, ServiceUnavailableException, } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';

import { ItinerariesService } from './itineraries.service';
import { ExchangeRatesService } from './exchange-rates.service';

import {
  Itinerary,
  ItineraryVisibility,
} from './schemas/itinerary.schema';


describe('ItinerariesService', () => {
  let service: ItinerariesService;

  // Simulate MongoDB operations
  const saveMock = jest.fn();
  const findByIdMock = jest.fn();
  const getRatesMock = jest.fn();

  const itineraryModelMock = Object.assign(
    jest.fn().mockImplementation((data: object) => ({
      ...data,
      save: saveMock,
    })),
    {
      findById: findByIdMock,
    },
  );

  beforeEach(async () => {
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        ItinerariesService,
        {
          provide: getModelToken(Itinerary.name),
          useValue: itineraryModelMock,
        },
        {
          provide: ExchangeRatesService,
          useValue: { getRates: getRatesMock },
        },
      ],
    }).compile();

    service = moduleRef.get(ItinerariesService);
  });

  it('should create an itinerary for the correct user', async () => {
    const userId = new Types.ObjectId().toString();

    const savedItinerary = {
      _id: new Types.ObjectId(),
      title: 'Italy Trip',
    };

    saveMock.mockResolvedValue(savedItinerary);

    const result = await service.create(
      {
        title: 'Italy Trip',
        startDate: '2026-12-10',
      },
      userId,
    );

    expect(itineraryModelMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Italy Trip',
        visibility: ItineraryVisibility.PRIVATE,
        days: [],
        transportCosts: [],
      }),
    );

    const createdData =
      itineraryModelMock.mock.calls[0][0] as {
        ownerId: Types.ObjectId;
      };

    expect(createdData.ownerId.toString()).toBe(userId);
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual(savedItinerary);
  });

  it('should reject access to another user itinerary', async () => {
    const userId = new Types.ObjectId().toString();
    const otherUserId = new Types.ObjectId();
    const itineraryId = new Types.ObjectId().toString();

    findByIdMock.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: itineraryId,
        ownerId: otherUserId,
        title: 'Private Trip',
      }),
    });

    await expect(
      service.findOne(itineraryId, userId),
    ).rejects.toThrow(ForbiddenException);
  });


it('should add a day with the correct order', async () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();
  const cityId = new Types.ObjectId().toString();

  // Simulate an itinerary that already has two days
  const itinerary = {
    ownerId: new Types.ObjectId(userId),
    days: [
      { order: 1, cityId: new Types.ObjectId() },
      { order: 2, cityId: new Types.ObjectId() },
    ],
    save: jest.fn().mockResolvedValue(undefined),
  };

  // Simulate finding the itinerary in MongoDB
  findByIdMock.mockReturnValue({
    exec: jest.fn().mockResolvedValue(itinerary),
  });

  // Add a third day
  await service.addDay(
    itineraryId,
    userId,
    { cityId },
  );

  // The itinerary should now contain three days
  expect(itinerary.days).toHaveLength(3);

  // The new day should have order 3
  expect(itinerary.days[2].order).toBe(3);

  // The new day should reference the supplied city
  expect(itinerary.days[2].cityId.toString()).toBe(cityId);

  // The changes should be saved
  expect(itinerary.save).toHaveBeenCalledTimes(1);
});


it('should update a day without changing its activities or order', async () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();
  const dayId = new Types.ObjectId().toString();
  const newCityId = new Types.ObjectId().toString();

  const itinerary = {
    ownerId: new Types.ObjectId(userId),
    days: [
      {
        _id: new Types.ObjectId(dayId),
        order: 1,
        cityId: new Types.ObjectId(),
        activities: [{ title: 'Museum visit' }],
        budgets: [],
      },
    ],
    save: jest.fn().mockResolvedValue(undefined),
  };

  findByIdMock.mockReturnValue({
    exec: jest.fn().mockResolvedValue(itinerary),
  });

  await service.updateDay(
    itineraryId,
    dayId,
    userId,
    { cityId: newCityId },
  );

  // The city should change
  expect(itinerary.days[0].cityId.toString()).toBe(newCityId);

  // The order should stay the same
  expect(itinerary.days[0].order).toBe(1);

  // Existing activities should remain
  expect(itinerary.days[0].activities).toEqual([
    { title: 'Museum visit' },
  ]);

  // The document should be saved
  expect(itinerary.save).toHaveBeenCalledTimes(1);
});

it('should delete a day and renumber the remaining days', async () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();

  const day1Id = new Types.ObjectId();
  const day2Id = new Types.ObjectId();
  const day3Id = new Types.ObjectId();

  const itinerary = {
    ownerId: new Types.ObjectId(userId),
    days: [
      {
        _id: day1Id,
        order: 1,
        activities: [],
        budgets: [],
      },
      {
        _id: day2Id,
        order: 2,
        activities: [],
        budgets: [],
      },
      {
        _id: day3Id,
        order: 3,
        activities: [{ title: 'City tour' }],
        budgets: [],
      },
    ],
    save: jest.fn().mockResolvedValue(undefined),
  };

  findByIdMock.mockReturnValue({
    exec: jest.fn().mockResolvedValue(itinerary),
  });

  // Delete the second day
  await service.deleteDay(
    itineraryId,
    day2Id.toString(),
    userId,
  );

  // Only two days should remain
  expect(itinerary.days).toHaveLength(2);

  // Their order must be consecutive
  expect(itinerary.days.map((day) => day.order)).toEqual([
    1,
    2,
  ]);

  // The correct day was removed
  expect(
    itinerary.days.map((day) => day._id.toString()),
  ).toEqual([
    day1Id.toString(),
    day3Id.toString(),
  ]);

  // Day 3's activity should still exist
  expect(itinerary.days[1].activities).toEqual([
    { title: 'City tour' },
  ]);

  expect(itinerary.save).toHaveBeenCalledTimes(1);
});


it('should reorder days without losing activities or budgets', async () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();

  const day1Id = new Types.ObjectId();
  const day2Id = new Types.ObjectId();
  const day3Id = new Types.ObjectId();

  const itinerary = {
    ownerId: new Types.ObjectId(userId),
    days: [
      {
        _id: day1Id,
        order: 1,
        cityId: new Types.ObjectId(),
        activities: [{ title: 'Visit Rome' }],
        budgets: [{ category: 'food', amountMinor: 3000, currency: 'EUR' }],
      },
      {
        _id: day2Id,
        order: 2,
        cityId: new Types.ObjectId(),
        activities: [{ title: 'Visit Florence' }],
        budgets: [],
      },
      {
        _id: day3Id,
        order: 3,
        cityId: new Types.ObjectId(),
        activities: [{ title: 'Visit Venice' }],
        budgets: [],
      },
    ],
    save: jest.fn().mockResolvedValue(undefined),
  };

  findByIdMock.mockReturnValue({
    exec: jest.fn().mockResolvedValue(itinerary),
  });

  // Change order from Rome, Florence, Venice
  // to Venice, Rome, Florence
  await service.reorderDays(
    itineraryId,
    userId,
    {
      dayIds: [
        day3Id.toString(),
        day1Id.toString(),
        day2Id.toString(),
      ],
    },
  );

  // Verify the new order
  expect(itinerary.days.map((day) => day._id.toString()))
    .toEqual([
      day3Id.toString(),
      day1Id.toString(),
      day2Id.toString(),
    ]);

  // Verify order numbers were recalculated
  expect(itinerary.days.map((day) => day.order))
    .toEqual([1, 2, 3]);

  // Verify activities stayed with their days
  expect(itinerary.days.map((day) => day.activities[0].title))
    .toEqual([
      'Visit Venice',
      'Visit Rome',
      'Visit Florence',
    ]);

  // Verify Rome's budget was preserved
  expect(itinerary.days[1].budgets).toEqual([
    {
      category: 'food',
      amountMinor: 3000,
      currency: 'EUR',
    },
  ]);

  expect(itinerary.save).toHaveBeenCalledTimes(1);
});


it('should reject reordering when a day is missing', async () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();

  const day1Id = new Types.ObjectId();
  const day2Id = new Types.ObjectId();

  const itinerary = {
    ownerId: new Types.ObjectId(userId),
    days: [
      { _id: day1Id, order: 1 },
      { _id: day2Id, order: 2 },
    ],
    save: jest.fn(),
  };

  findByIdMock.mockReturnValue({
    exec: jest.fn().mockResolvedValue(itinerary),
  });

  // Only one ID supplied for a two-day itinerary
  await expect(
    service.reorderDays(itineraryId, userId, {
      dayIds: [day1Id.toString()],
    }),
  ).rejects.toThrow(BadRequestException);

  // No changes should be saved
  expect(itinerary.save).not.toHaveBeenCalled();

  // The original days must remain unchanged
  expect(itinerary.days.map((day) => day.order))
    .toEqual([1, 2]);
});


it('should add an activity to the correct day', async () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();
  const dayId = new Types.ObjectId();

  const activities: Array<{
    title: string;
    description?: string;
    attractionId?: Types.ObjectId | null;
    images: unknown[];
  }> = [];

  const itinerary = {
    ownerId: new Types.ObjectId(userId),
    days: [
      {
        _id: dayId,
        order: 1,
        cityId: new Types.ObjectId(),
        activities,
        budgets: [],
      },
      {
        _id: new Types.ObjectId(),
        order: 2,
        cityId: new Types.ObjectId(),
        activities: [],
        budgets: [],
      },
    ],
    save: jest.fn().mockResolvedValue(undefined),
  };

  findByIdMock.mockReturnValue({
    exec: jest.fn().mockResolvedValue(itinerary),
  });

  await service.addActivity(
    itineraryId,
    dayId.toString(),
    userId,
    {
      title: 'Visit Colosseum',
      description: 'Explore the Roman amphitheatre',
    },
  );

  // Activity added to Day 1
  expect(itinerary.days[0].activities).toHaveLength(1);

  expect(activities[0].title).toBe(
    'Visit Colosseum',
  );

  expect(activities[0].description).toBe(
    'Explore the Roman amphitheatre',
  );

  expect(activities[0].images).toEqual([]);

  // Day 2 must remain unchanged
  expect(itinerary.days[1].activities).toHaveLength(0);

  expect(itinerary.save).toHaveBeenCalledTimes(1);
});


it('should calculate budget totals separately by currency', async () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();

  const itinerary = {
    ownerId: new Types.ObjectId(userId),

    days: [
      {
        budgets: [
          {
            category: 'food',
            amountMinor: 2500,
            currency: 'EUR',
          },
          {
            category: 'accommodation',
            amountMinor: 10000,
            currency: 'EUR',
          },
          {
            category: 'activities',
            amountMinor: 1500,
            currency: 'EUR',
          },
        ],
      },
      {
        budgets: [
          {
            category: 'local_transportation',
            amountMinor: 2000,
            currency: 'EUR',
          },
        ],
      },
    ],

    transportCosts: [
      {
        amountMinor: 4500,
        currency: 'EUR',
      },
      {
        amountMinor: 3000,
        currency: 'USD',
      },
    ],
  };

  findByIdMock.mockReturnValue({
    exec: jest.fn().mockResolvedValue(itinerary),
  });

  const result = await service.calculateBudget(
    itineraryId,
    userId,
  );

  expect(result.currencies).toHaveLength(2);

  const eur = result.currencies.find(
    (item) => item.currency === 'EUR',
  );

  const usd = result.currencies.find(
    (item) => item.currency === 'USD',
  );

  // Verify EUR expenses
  expect(eur?.foodMinor).toBe(2500);
  expect(eur?.accommodationMinor).toBe(10000);
  expect(eur?.activitiesMinor).toBe(1500);
  expect(eur?.localTransportationMinor).toBe(2000);
  expect(eur?.intercityTransportationMinor).toBe(4500);

  // Total: 25 + 100 + 15 + 20 + 45 = 205 EUR
  expect(eur?.totalMinor).toBe(20500);

  // USD must remain separate
  expect(usd?.totalMinor).toBe(3000);
  expect(usd?.intercityTransportationMinor).toBe(3000);
});


it('should update an activity without affecting other data', async () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();
  const dayId = new Types.ObjectId();
  const activityId = new Types.ObjectId();

  const itinerary = {
    ownerId: new Types.ObjectId(userId),
    days: [
      {
        _id: dayId,
        order: 1,
        activities: [
          {
            _id: activityId,
            title: 'Visit Colosseum',
            description: 'Original description',
            images: [{ url: 'https://example.com/photo.jpg' }],
          },
          {
            _id: new Types.ObjectId(),
            title: 'Visit Vatican Museums',
            images: [],
          },
        ],
        budgets: [
          {
            category: 'food',
            amountMinor: 2500,
            currency: 'EUR',
          },
        ],
      },
    ],
    save: jest.fn().mockResolvedValue(undefined),
  };

  findByIdMock.mockReturnValue({
    exec: jest.fn().mockResolvedValue(itinerary),
  });

  await service.updateActivity(
    itineraryId,
    dayId.toString(),
    activityId.toString(),
    userId,
    {
      title: 'Colosseum Guided Tour',
    },
  );

  // The selected activity is updated
  expect(itinerary.days[0].activities[0].title)
    .toBe('Colosseum Guided Tour');

  // Its description remains unchanged
  expect(itinerary.days[0].activities[0].description)
    .toBe('Original description');

  // Its images are preserved
  expect(itinerary.days[0].activities[0].images)
    .toHaveLength(1);

  // Other activities remain unchanged
  expect(itinerary.days[0].activities[1].title)
    .toBe('Visit Vatican Museums');

  // Budgets are preserved
  expect(itinerary.days[0].budgets[0].amountMinor)
    .toBe(2500);

  expect(itinerary.save).toHaveBeenCalledTimes(1);
});


it('should delete only the selected activity', async () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();
  const dayId = new Types.ObjectId();

  const activity1Id = new Types.ObjectId();
  const activity2Id = new Types.ObjectId();

  const itinerary = {
    ownerId: new Types.ObjectId(userId),
    days: [
      {
        _id: dayId,
        order: 1,
        activities: [
          {
            _id: activity1Id,
            title: 'Visit Colosseum',
          },
          {
            _id: activity2Id,
            title: 'Visit Vatican Museums',
          },
        ],
        budgets: [
          {
            category: 'food',
            amountMinor: 3000,
            currency: 'EUR',
          },
        ],
      },
    ],
    save: jest.fn().mockResolvedValue(undefined),
  };

  findByIdMock.mockReturnValue({
    exec: jest.fn().mockResolvedValue(itinerary),
  });

  // Delete the Colosseum activity
  await service.deleteActivity(
    itineraryId,
    dayId.toString(),
    activity1Id.toString(),
    userId,
  );

  // Only one activity should remain
  expect(itinerary.days[0].activities).toHaveLength(1);

  // The correct activity was deleted
  expect(itinerary.days[0].activities[0]._id.toString())
    .toBe(activity2Id.toString());

  // The remaining activity is unchanged
  expect(itinerary.days[0].activities[0].title)
    .toBe('Visit Vatican Museums');

  // The day's budget is unaffected
  expect(itinerary.days[0].budgets[0].amountMinor)
    .toBe(3000);

  // Changes are saved
  expect(itinerary.save).toHaveBeenCalledTimes(1);
});


it('should convert expenses into the requested currency', async () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();

  // Simulated itinerary stored in MongoDB
  const itinerary = {
    ownerId: new Types.ObjectId(userId),

    days: [
      {
        budgets: [
          {
            category: 'accommodation',
            amountMinor: 10000,
            currency: 'EUR',
          },
          {
            category: 'food',
            amountMinor: 5500,
            currency: 'USD',
          },
        ],
      },
    ],

    transportCosts: [],
  };

  findByIdMock.mockReturnValue({
    exec: jest.fn().mockResolvedValue(itinerary),
  });

  // Mock FXRatesAPI: 1 EUR = 1.10 USD
  getRatesMock.mockResolvedValue({
    success: true,
    base: 'EUR',
    date: '2026-11-10',
    rates: {
      USD: 1.10,
    },
  });

  // Convert the entire budget to EUR
  const result = await service.calculateConvertedBudget(
    itineraryId,
    userId,
    'EUR',
  );

  // 100 EUR + (55 USD / 1.10) = 150 EUR
  expect(result.targetCurrency).toBe('EUR');
  expect(result.totalMinor).toBe(15000);

  // Verify that the API was requested with EUR as base
  expect(getRatesMock).toHaveBeenCalledWith('EUR');
  expect(getRatesMock).toHaveBeenCalledTimes(1);

  // Verify that both currencies were included
  expect(result.breakdown).toHaveLength(2);

  expect(result.breakdown).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        originalCurrency: 'EUR',
        convertedMinor: 10000,
      }),
      expect.objectContaining({
        originalCurrency: 'USD',
        convertedMinor: 5000,
      }),
    ]),
  );

  // Verify the reported exchange-rate date
  expect(result.rateDate).toBe('2026-11-10');
});


it('should reject conversion when an exchange rate is missing', async () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();

  const itinerary = {
    ownerId: new Types.ObjectId(userId),

    days: [
      {
        budgets: [
          {
            category: 'food',
            amountMinor: 5000,
            currency: 'USD',
          },
        ],
      },
    ],

    transportCosts: [],
  };

  findByIdMock.mockReturnValue({
    exec: jest.fn().mockResolvedValue(itinerary),
  });

  // Simulate an API response without a USD rate
  getRatesMock.mockResolvedValue({
    success: true,
    base: 'EUR',
    date: '2026-11-10',
    rates: {},
  });

  await expect(
    service.calculateConvertedBudget(
      itineraryId,
      userId,
      'EUR',
    ),
  ).rejects.toThrow(ServiceUnavailableException);

  expect(getRatesMock).toHaveBeenCalledWith('EUR');
});



it('should propagate FXRatesAPI service failures', async () => {
  const userId = new Types.ObjectId().toString();
  const itineraryId = new Types.ObjectId().toString();

  const itinerary = {
    ownerId: new Types.ObjectId(userId),
    days: [],
    transportCosts: [
      {
        amountMinor: 8000,
        currency: 'EUR',
      },
    ],
  };

  findByIdMock.mockReturnValue({
    exec: jest.fn().mockResolvedValue(itinerary),
  });

  getRatesMock.mockRejectedValue(
    new ServiceUnavailableException(
      'Exchange rate provider unavailable',
    ),
  );

  await expect(
    service.calculateConvertedBudget(
      itineraryId,
      userId,
      'USD',
    ),
  ).rejects.toThrow(ServiceUnavailableException);

  expect(getRatesMock).toHaveBeenCalledWith('USD');
  expect(getRatesMock).toHaveBeenCalledTimes(1);
});



});
