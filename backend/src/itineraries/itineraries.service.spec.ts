
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { jest } from '@jest/globals';

import { ItinerariesService } from './itineraries.service';
import { ExchangeRatesService } from './exchange-rates.service';
import { MediaService } from '../media/media.service';
import { UsersService } from '../users/users.service';
import { Country } from '../reference/schemas/country.schema';
import { City } from '../reference/schemas/city.schema';
import { ReferenceLookupService } from '../reference/reference-lookup.service';
import { CurrencyService } from '../reference/currency.service';
import { AirportsService } from '../flights/airports.service';
import { UserStatus } from '../enums/user-status.enum';
import { AddTransportCostDto } from './dto/add-transport-cost.dto';
import {
  Itinerary,
  ItineraryVisibility,
} from './schemas/itinerary.schema';

describe('ItinerariesService', () => {
  let service: ItinerariesService;

  const saveMock = jest.fn<() => Promise<unknown>>();
  const findByIdMock = jest.fn<(id: string) => unknown>();
  const findOneAndUpdateMock = jest.fn<(...args: unknown[]) => unknown>();
  const findOneMock = jest.fn<(...args: unknown[]) => unknown>();
  const getRatesMock = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const findUserMock = jest.fn<
    (userId: string) => Promise<{
      name: string;
      preferredCurrency: string;
      status: UserStatus;
    }>
  >();
  const findMock = jest.fn<(...args: unknown[]) => unknown>();
  const countDocumentsMock = jest.fn<(...args: unknown[]) => unknown>();
  const distinctMock = jest.fn<(...args: unknown[]) => unknown>();
  const referenceCountryId = new Types.ObjectId();
  const referenceFindMock = jest.fn<
    (filter: Record<string, unknown>) => unknown
  >();
  const isSupportedCurrencyMock = jest.fn<(code: string) => Promise<boolean>>();
  const cityFindByIdMock = jest.fn<(...args: unknown[]) => unknown>();
  const findActiveNamesMock = jest.fn<(ids: string[]) => Promise<Map<string, string>>>();

  const referenceQuery = (value: unknown) => ({
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: resolvedMock(value),
  });

  type ItineraryModelInstance = object & {
    save: typeof saveMock;
  };

  const itineraryModelMock = Object.assign(
    jest.fn<(data: object) => ItineraryModelInstance>()
      .mockImplementation((data): ItineraryModelInstance => ({
        ...data,
        save: saveMock,
      })),
    {
      findById: findByIdMock,
      findOne: findOneMock,
      findOneAndUpdate: findOneAndUpdateMock,
      find: findMock,
      countDocuments: countDocumentsMock,
      distinct: distinctMock,
    },
  );

  const resolvedMock = <T>(value: T) =>
    jest.fn<() => Promise<T>>().mockResolvedValue(value);

  beforeEach(async () => {
    jest.clearAllMocks();
    isSupportedCurrencyMock.mockResolvedValue(true);
    findActiveNamesMock.mockImplementation(
      async (ids) => new Map(ids.map((i) => [i, 'Owner'])),
    );
    cityFindByIdMock.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: async () => ({ _id: new Types.ObjectId(), code: 'CAI', name: 'Cairo' }),
    });
    findUserMock.mockResolvedValue({
      name: 'Itinerary author',
      preferredCurrency: 'EUR',
      status: UserStatus.ACTIVE,
    });
    referenceFindMock.mockImplementation((filter) => {
      const ids = (
        filter._id as { $in?: Types.ObjectId[] } | undefined
      )?.$in;
      if (!ids) {
        return referenceQuery([]);
      }
      return referenceQuery(
        ids.map((id) => ({
          _id: id,
          country: referenceCountryId,
        })),
      );
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        ItinerariesService,
        ReferenceLookupService,
        {
          provide: CurrencyService,
          useValue: { isSupportedCurrency: isSupportedCurrencyMock },
        },
        { provide: getModelToken('Report'), useValue: {} },
        { provide: getConnectionToken(), useValue: {} },
        {
          provide: getModelToken(Itinerary.name),
          useValue: itineraryModelMock,
        },
        {
          provide: getModelToken(Country.name),
          useValue: { find: referenceFindMock },
        },
        {
          provide: getModelToken(City.name),
          useValue: {
            find: referenceFindMock,
            findById: cityFindByIdMock,
          },
        },
        {
          provide: AirportsService,
          useValue: {},
        },
        {
          provide: ExchangeRatesService,
          useValue: { getRates: getRatesMock },
        },
        {
          provide: MediaService,
          useValue: {},
        },
        {
          provide: UsersService,
          useValue: {
            findById: findUserMock,
            findActiveNamesByIds: findActiveNamesMock,
          },
        },
      ],
    }).compile();

    service = moduleRef.get(ItinerariesService);
  });

  it('should sort and paginate the authenticated user itinerary listing', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraries = [
      { title: 'Newest', updatedAt: new Date('2026-11-20') },
    ];
    const exec = resolvedMock(itineraries);
    findMock.mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnValue({ exec }),
    });
    countDocumentsMock.mockReturnValue({
      exec: resolvedMock(11),
    });

    const result = await service.findMyItineraries(userId, {
      page: 2,
      limit: 10,
    });

    expect(findMock).toHaveBeenCalledWith({
      ownerId: expect.any(Types.ObjectId),
    });
    expect(result.data).toEqual(itineraries);
    expect(result.pagination).toEqual({
      page: 2,
      limit: 10,
      total: 11,
      totalPages: 2,
    });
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
        countryIds: [new Types.ObjectId().toString()],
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

    const createdData = itineraryModelMock.mock.calls[0][0] as {
      ownerId: Types.ObjectId;
    };

    expect(createdData.ownerId.toString()).toBe(userId);
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual(savedItinerary);
  });

  it('rejects itinerary creation when a selected country is unknown', async () => {
    referenceFindMock.mockReturnValue(referenceQuery([]));

    await expect(
      service.create(
        {
          title: 'Unknown country trip',
          startDate: '2026-12-10',
          countryIds: [new Types.ObjectId().toString()],
        },
        new Types.ObjectId().toString(),
      ),
    ).rejects.toThrow(BadRequestException);
    expect(itineraryModelMock).not.toHaveBeenCalled();
  });

  it('rejects a day city outside the itinerary countries', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const cityId = new Types.ObjectId().toString();
    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      countryIds: [referenceCountryId],
      days: [],
      save: resolvedMock(undefined),
    };
    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });
    referenceFindMock.mockImplementation((filter) => {
      const ids = (
        filter._id as { $in?: Types.ObjectId[] } | undefined
      )?.$in;
      return referenceQuery(
        ids?.map((id) => ({
          _id: id,
          country: new Types.ObjectId(),
        })) ?? [],
      );
    });

    await expect(
      service.addDay(itineraryId, userId, { cityId }),
    ).rejects.toThrow(BadRequestException);
    expect(itinerary.days).toHaveLength(0);
    expect(itinerary.save).not.toHaveBeenCalled();
  });

  it('rejects a country update that would orphan an existing day city', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const cityId = new Types.ObjectId();
    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      countryIds: [referenceCountryId],
      days: [{ cityId, order: 1 }],
      save: resolvedMock(undefined),
    };
    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    await expect(
      service.update(itineraryId, userId, {
        countryIds: [new Types.ObjectId().toString()],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(itinerary.countryIds).toEqual([referenceCountryId]);
    expect(itinerary.save).not.toHaveBeenCalled();
  });

  it('should reject access to another user itinerary', async () => {
    const userId = new Types.ObjectId().toString();
    const otherUserId = new Types.ObjectId();
    const itineraryId = new Types.ObjectId().toString();

    findByIdMock.mockReturnValue({
      exec: resolvedMock({
        _id: itineraryId,
        ownerId: otherUserId,
        title: 'Private Trip',
      }),
    });

    await expect(
      service.findOne(itineraryId, userId),
    ).rejects.toThrow(ForbiddenException);
  });

  it('adds a day through one conditional update capped at 60 days', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const cityId = new Types.ObjectId().toString();
    const itinerary = {
      _id: new Types.ObjectId(itineraryId),
      ownerId: new Types.ObjectId(userId),
      days: [],
      countryIds: [referenceCountryId],
      save: resolvedMock(undefined),
    };
    const updated = { days: [{ order: 1 }] };
    findByIdMock.mockReturnValue({ exec: resolvedMock(itinerary) });
    findOneAndUpdateMock.mockReturnValue({ exec: resolvedMock(updated) });

    const result = await service.addDay(itineraryId, userId, { cityId });

    expect(result).toBe(updated);
    const [filter] = findOneAndUpdateMock.mock.calls[0] as [
      { _id: Types.ObjectId; $expr: unknown },
    ];
    expect(filter.$expr).toEqual({ $lt: [{ $size: '$days' }, 60] });
    expect(itinerary.save).not.toHaveBeenCalled();
  });

  it('rejects a day when the conditional update finds the itinerary full', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const itinerary = {
      _id: new Types.ObjectId(itineraryId),
      ownerId: new Types.ObjectId(userId),
      days: [],
      countryIds: [referenceCountryId],
    };
    findByIdMock.mockReturnValue({ exec: resolvedMock(itinerary) });
    findOneAndUpdateMock.mockReturnValue({ exec: resolvedMock(null) });

    await expect(
      service.addDay(itineraryId, userId, {
        cityId: new Types.ObjectId().toString(),
      }),
    ).rejects.toThrow('An itinerary cannot exceed 60 days');
  });

  it('rejects a budget entry in a regex-valid but unsupported currency', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const dayId = new Types.ObjectId();
    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      days: [{ _id: dayId, budgets: [] as unknown[] }],
      save: resolvedMock(undefined),
    };
    findByIdMock.mockReturnValue({ exec: resolvedMock(itinerary) });
    isSupportedCurrencyMock.mockResolvedValue(false);

    await expect(
      service.addBudgetEntry(itineraryId, dayId.toString(), userId, {
        category: 'food',
        amountMinor: 100,
        currency: 'ZZZ',
      } as never),
    ).rejects.toThrow(BadRequestException);
    expect(itinerary.days[0].budgets).toHaveLength(0);
    expect(itinerary.save).not.toHaveBeenCalled();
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
      countryIds: [referenceCountryId],
      save: resolvedMock(undefined),
    };

    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    await service.updateDay(
      itineraryId,
      dayId,
      userId,
      { cityId: newCityId },
    );

    expect(itinerary.days[0].cityId.toString()).toBe(newCityId);
    expect(itinerary.days[0].order).toBe(1);

    expect(itinerary.days[0].activities).toEqual([
      { title: 'Museum visit' },
    ]);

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
      transportCosts: [
        { amountMinor: 500, currency: 'EUR' },
      ],
      save: resolvedMock(undefined),
    };

    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    await service.deleteDay(
      itineraryId,
      day2Id.toString(),
      userId,
    );

    expect(itinerary.days).toHaveLength(2);

    expect(itinerary.days.map((day) => day.order)).toEqual([
      1,
      2,
    ]);

    expect(
      itinerary.days.map((day) => day._id.toString()),
    ).toEqual([
      day1Id.toString(),
      day3Id.toString(),
    ]);

    expect(itinerary.days[1].activities).toEqual([
      { title: 'City tour' },
    ]);
    expect(itinerary.transportCosts).toHaveLength(1);

    expect(itinerary.save).toHaveBeenCalledTimes(1);
  });

  it('prevents deleting a day while it has an assigned transport expense', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const dayId = new Types.ObjectId();
    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      days: [
        { _id: dayId, order: 1, activities: [], budgets: [] },
      ],
      transportCosts: [
        {
          dayId,
          amountMinor: 1200,
          currency: 'EUR',
        },
      ],
      save: resolvedMock(undefined),
    };
    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    await expect(
      service.deleteDay(itineraryId, dayId.toString(), userId),
    ).rejects.toThrow(ConflictException);

    expect(itinerary.days).toHaveLength(1);
    expect(itinerary.transportCosts).toHaveLength(1);
    expect(itinerary.save).not.toHaveBeenCalled();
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
          budgets: [
            {
              category: 'food',
              amountMinor: 3000,
              currency: 'EUR',
            },
          ],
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
      save: resolvedMock(undefined),
    };

    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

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

    expect(
      itinerary.days.map((day) => day._id.toString()),
    ).toEqual([
      day3Id.toString(),
      day1Id.toString(),
      day2Id.toString(),
    ]);

    expect(
      itinerary.days.map((day) => day.order),
    ).toEqual([1, 2, 3]);

    expect(
      itinerary.days.map((day) => day.activities[0].title),
    ).toEqual([
      'Visit Venice',
      'Visit Rome',
      'Visit Florence',
    ]);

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
      exec: resolvedMock(itinerary),
    });

    await expect(
      service.reorderDays(itineraryId, userId, {
        dayIds: [day1Id.toString()],
      }),
    ).rejects.toThrow(BadRequestException);

    expect(itinerary.save).not.toHaveBeenCalled();

    expect(
      itinerary.days.map((day) => day.order),
    ).toEqual([1, 2]);
  });

  it('should add an activity to the correct day', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const dayId = new Types.ObjectId();

    const activities: Array<{
      title: string;
      description?: string;
      time?: string;
      costMinor?: number;
      costCurrency?: string;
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
      save: resolvedMock(undefined),
    };

    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    await service.addActivity(
      itineraryId,
      dayId.toString(),
      userId,
      {
        title: 'Visit Colosseum',
        description: 'Explore the Roman amphitheatre',
        time: '09:30',
        costMinor: 2500,
        costCurrency: 'EUR',
      },
    );

    expect(itinerary.days[0].activities).toHaveLength(1);
    expect(activities[0].title).toBe('Visit Colosseum');

    expect(activities[0].description).toBe(
      'Explore the Roman amphitheatre',
    );
    expect(activities[0].time).toBe('09:30');
    expect(activities[0].costMinor).toBe(2500);
    expect(activities[0].costCurrency).toBe('EUR');

    expect(activities[0].images).toEqual([]);
    expect(itinerary.days[1].activities).toHaveLength(0);
    expect(itinerary.save).toHaveBeenCalledTimes(1);
  });

  it('rejects transport costs with an unsupported currency or unknown city', async () => {
    const userId = new Types.ObjectId().toString();
    const dayId = new Types.ObjectId();
    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      days: [{ _id: dayId, order: 1, activities: [], budgets: [] }],
      transportCosts: [],
      save: resolvedMock(undefined),
    };
    findByIdMock.mockReturnValue({ exec: resolvedMock(itinerary) });
    const dto = {
      dayId: dayId.toString(),
      fromCityId: new Types.ObjectId().toString(),
      toCityId: new Types.ObjectId().toString(),
      mode: 'train',
      amountMinor: 100,
      currency: 'XXX',
    };
    isSupportedCurrencyMock.mockResolvedValue(false);
    await expect(
      service.addTransportCost(new Types.ObjectId().toString(), userId, dto as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    isSupportedCurrencyMock.mockResolvedValue(true);
    cityFindByIdMock.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: async () => null,
    });
    await expect(
      service.addTransportCost(new Types.ObjectId().toString(), userId, { ...dto, currency: 'EUR' } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(itinerary.save).not.toHaveBeenCalled();
  });

  it('should associate a transport cost with a valid itinerary day', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const dayId = new Types.ObjectId();

    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      days: [
        {
          _id: dayId,
          order: 1,
          activities: [],
          budgets: [],
        },
      ],
      transportCosts: [] as Array<{
        dayId: Types.ObjectId;
        fromCityId: Types.ObjectId;
        toCityId: Types.ObjectId;
        mode: string;
        description?: string;
        amountMinor: number;
        currency: string;
      }>,
      save: resolvedMock(undefined),
    };

    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    await service.addTransportCost(
      itineraryId,
      userId,
      {
        dayId: dayId.toString(),
        fromCityId: new Types.ObjectId().toString(),
        toCityId: new Types.ObjectId().toString(),
        mode: 'train',
        amountMinor: 1500,
        currency: 'EUR',
      },
    );

    expect(itinerary.transportCosts).toHaveLength(1);
    expect(itinerary.transportCosts[0].dayId.toString())
      .toBe(dayId.toString());
    expect(itinerary.transportCosts[0].mode).toBe('train');
  });

  it('updates transport mode while retaining legacy records without a mode', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const transportId = new Types.ObjectId();
    const legacyCost: {
      _id: Types.ObjectId;
      fromCityId: Types.ObjectId;
      toCityId: Types.ObjectId;
      amountMinor: number;
      currency: string;
      mode?: string;
    } = {
      _id: transportId,
      fromCityId: new Types.ObjectId(),
      toCityId: new Types.ObjectId(),
      amountMinor: 900,
      currency: 'EUR',
    };
    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      days: [],
      transportCosts: [legacyCost],
      save: resolvedMock(undefined),
    };
    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    await service.updateTransportCost(
      itineraryId,
      transportId.toString(),
      userId,
      { mode: 'bus' },
    );

    expect(legacyCost.mode).toBe('bus');
    expect(itinerary.save).toHaveBeenCalledTimes(1);
  });

  it('should reject a transport cost for another itinerary day', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();

    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      days: [
        {
          _id: new Types.ObjectId(),
          order: 1,
          activities: [],
          budgets: [],
        },
      ],
      transportCosts: [],
      save: resolvedMock(undefined),
    };

    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    await expect(
      service.addTransportCost(
        itineraryId,
        userId,
        {
          dayId: new Types.ObjectId().toString(),
          fromCityId: new Types.ObjectId().toString(),
          toCityId: new Types.ObjectId().toString(),
          mode: 'train',
          amountMinor: 1500,
          currency: 'EUR',
        },
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('should reject a transport cost without an itinerary day', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      days: [
        {
          _id: new Types.ObjectId(),
          order: 1,
          activities: [],
          budgets: [],
        },
      ],
      transportCosts: [],
      save: resolvedMock(undefined),
    };
    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    await expect(
      service.addTransportCost(
        itineraryId,
        userId,
        {
          fromCityId: new Types.ObjectId().toString(),
          toCityId: new Types.ObjectId().toString(),
          amountMinor: 100,
          currency: 'EUR',
        } as AddTransportCostDto,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('should group consecutive days in the same city with budget subtotals', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const romeId = new Types.ObjectId();
    const parisId = new Types.ObjectId();
    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      days: [
        {
          _id: new Types.ObjectId(),
          order: 1,
          cityId: romeId,
          activities: [
            { costMinor: 500, costCurrency: 'EUR' },
          ],
          budgets: [
            { category: 'food', amountMinor: 1000, currency: 'EUR' },
          ],
        },
        {
          _id: new Types.ObjectId(),
          order: 2,
          cityId: romeId,
          activities: [],
          budgets: [
            { category: 'accommodation', amountMinor: 2000, currency: 'EUR' },
          ],
        },
        {
          _id: new Types.ObjectId(),
          order: 3,
          cityId: parisId,
          activities: [],
          budgets: [],
        },
      ],
      transportCosts: [],
      save: resolvedMock(undefined),
    };
    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    const result = await service.findOne(itineraryId, userId);

    expect(result.cityGroups).toEqual([
      expect.objectContaining({
        cityId: romeId.toString(),
        startDayOrder: 1,
        endDayOrder: 2,
        dayCount: 2,
        budgetSubtotal: [
          { currency: 'EUR', totalMinor: 3500 },
        ],
      }),
      expect.objectContaining({
        cityId: parisId.toString(),
        dayCount: 1,
        budgetSubtotal: [],
      }),
    ]);
  });

  it('should apply public country, city and duration filters', async () => {
    const countryId = new Types.ObjectId();
    const cityId = new Types.ObjectId();
    const findChain = {
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: resolvedMock([]),
    };
    findMock.mockReturnValue(findChain);
    countDocumentsMock.mockReturnValue({
      exec: resolvedMock(0),
    });
    distinctMock.mockReturnValue({
      exec: resolvedMock([]),
    });

    const result = await service.searchPublicItineraries({
      search: 'Rome',
      countryId: countryId.toString(),
      cityId: cityId.toString(),
      minDays: 3,
      maxDays: 7,
      page: 1,
      limit: 10,
    });

    expect(findMock).toHaveBeenCalledWith(
      expect.objectContaining({
        visibility: ItineraryVisibility.PUBLIC,
        $or: [{ title: { $regex: 'Rome', $options: 'i' } }],
        countryIds: countryId,
        'days.cityId': cityId,
        $expr: expect.objectContaining({ $and: expect.any(Array) }),
      }),
    );
    expect(result.pagination.total).toBe(0);
  });

  it('matches public-search keywords against country and city names', async () => {
    const countryId = new Types.ObjectId();
    const cityId = new Types.ObjectId();
    referenceFindMock.mockReturnValue(
      referenceQuery([{ _id: countryId }, { _id: cityId }]),
    );
    distinctMock.mockReturnValue({
      exec: resolvedMock([]),
    });
    findMock.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: resolvedMock([]),
    });
    countDocumentsMock.mockReturnValue({
      exec: resolvedMock(0),
    });

    await service.searchPublicItineraries({
      search: 'Rome',
      page: 1,
      limit: 10,
    });

    expect(distinctMock).toHaveBeenCalledWith(
      'ownerId',
      expect.objectContaining({
        $or: [
          { title: { $regex: 'Rome', $options: 'i' } },
          { countryIds: { $in: [countryId, cityId] } },
          { 'days.cityId': { $in: [countryId, cityId] } },
        ],
      }),
    );
  });

  it('excludes public search results owned by deactivated users', async () => {
    const activeOwnerId = new Types.ObjectId();
    const deactivatedOwnerId = new Types.ObjectId();
    const activeItinerary = {
      _id: new Types.ObjectId(),
      ownerId: activeOwnerId,
      title: 'Visible trip',
      countryIds: [],
      startDate: new Date('2026-12-10'),
      visibility: ItineraryVisibility.PUBLIC,
      days: [],
      createdAt: new Date('2026-11-20'),
    };
    distinctMock.mockReturnValue({
      exec: resolvedMock([activeOwnerId, deactivatedOwnerId]),
    });
    findActiveNamesMock.mockResolvedValue(
      new Map([[activeOwnerId.toString(), 'Visible Author']]),
    );
    findMock.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: resolvedMock([activeItinerary]),
    });
    countDocumentsMock.mockReturnValue({
      exec: resolvedMock(1),
    });

    const result = await service.searchPublicItineraries({
      page: 1,
      limit: 10,
    });

    expect(findMock).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: { $in: [activeOwnerId] },
      }),
    );
    expect(result.data).toHaveLength(1);
    expect(result.data[0].ownerId).toBe(activeOwnerId);
    expect(result.data[0].author).toEqual({
      id: activeOwnerId.toString(),
      name: 'Visible Author',
    });
    expect(result.data[0].author).not.toHaveProperty('email');
    expect(result.pagination.total).toBe(1);
  });

  it('hides a public itinerary when its owner is deactivated', async () => {
    const ownerId = new Types.ObjectId();
    const itineraryId = new Types.ObjectId();
    findOneMock.mockReturnValue({
      exec: resolvedMock({
        _id: itineraryId,
        ownerId,
        visibility: ItineraryVisibility.PUBLIC,
        days: [],
        toObject: () => ({
          _id: itineraryId,
          ownerId,
          visibility: ItineraryVisibility.PUBLIC,
          days: [],
        }),
      }),
    });
    findUserMock.mockResolvedValue({
      name: 'Deactivated author',
      preferredCurrency: 'EUR',
      status: UserStatus.DEACTIVATED,
    });

    await expect(
      service.findPublicItinerary(itineraryId.toString()),
    ).rejects.toThrow(NotFoundException);
  });

  it('does not clone a public itinerary owned by a deactivated user', async () => {
    const ownerId = new Types.ObjectId();
    const sourceId = new Types.ObjectId();
    const userId = new Types.ObjectId().toString();
    findOneMock.mockReturnValue({
      exec: resolvedMock({
        ownerId,
        days: [],
        transportCosts: [],
        countryIds: [],
        title: 'Private after deactivation',
        startDate: new Date('2026-12-10'),
      }),
    });
    findUserMock.mockResolvedValue({
      name: 'Deactivated author',
      preferredCurrency: 'EUR',
      status: UserStatus.DEACTIVATED,
    });

    await expect(
      service.clonePublicItinerary(sourceId.toString(), userId),
    ).rejects.toThrow(NotFoundException);
    expect(itineraryModelMock).not.toHaveBeenCalled();
  });

  it('returns public author display data and derived UTC day dates only', async () => {
    const ownerId = new Types.ObjectId();
    const itineraryId = new Types.ObjectId();
    const itinerary = {
      _id: itineraryId,
      ownerId,
      title: 'Rome weekend',
      startDate: new Date('2026-12-10T00:00:00.000Z'),
      visibility: ItineraryVisibility.PUBLIC,
      days: [
        { _id: new Types.ObjectId(), order: 1, activities: [], budgets: [] },
        { _id: new Types.ObjectId(), order: 2, activities: [], budgets: [] },
      ],
      transportCosts: [],
      toObject: () => ({
        _id: itineraryId,
        ownerId,
        title: 'Rome weekend',
        startDate: new Date('2026-12-10T00:00:00.000Z'),
        visibility: ItineraryVisibility.PUBLIC,
        days: [
          { _id: new Types.ObjectId(), order: 1, activities: [], budgets: [] },
          { _id: new Types.ObjectId(), order: 2, activities: [], budgets: [] },
        ],
        transportCosts: [],
      }),
    };
    findOneMock.mockReturnValue({ exec: resolvedMock(itinerary) });
    findUserMock.mockResolvedValue({
      name: 'Public Author',
      preferredCurrency: 'EUR',
      status: UserStatus.ACTIVE,
    });

    const result = await service.findPublicItinerary(
      itineraryId.toString(),
    );

    expect(result.author).toEqual({
      id: ownerId.toString(),
      name: 'Public Author',
    });
    expect(result.author).not.toHaveProperty('email');
    expect(result.days.map((day) => day.date)).toEqual([
      '2026-12-10',
      '2026-12-11',
    ]);
  });

  it('should reject invalid public duration ranges', async () => {
    await expect(
      service.searchPublicItineraries({
        minDays: 8,
        maxDays: 3,
        page: 1,
        limit: 10,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should calculate budget totals separately by currency', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const day1Id = new Types.ObjectId();
    const day2Id = new Types.ObjectId();

    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      days: [
        {
          _id: day1Id,
          order: 1,
          activities: [
            {
              costMinor: 1200,
              costCurrency: 'EUR',
            },
          ],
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
          _id: day2Id,
          order: 2,
          activities: [],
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
          dayId: day1Id,
          amountMinor: 4500,
          currency: 'EUR',
        },
        {
          dayId: day2Id,
          amountMinor: 3000,
          currency: 'USD',
        },
      ],
    };

    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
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

    expect(eur?.foodMinor).toBe(2500);
    expect(eur?.accommodationMinor).toBe(10000);
    expect(eur?.activitiesMinor).toBe(2700);
    expect(eur?.localTransportationMinor).toBe(2000);
    expect(eur?.intercityTransportationMinor).toBe(4500);
    expect(eur?.totalMinor).toBe(21700);

    expect(usd?.totalMinor).toBe(3000);
    expect(usd?.intercityTransportationMinor).toBe(3000);
    expect(result.days).toHaveLength(2);
    expect(result.days[0].dayId).toBe(day1Id.toString());
    expect(result.days[0].currencies[0].activitiesMinor).toBe(2700);
    expect(result.days[0].currencies[0].intercityTransportationMinor).toBe(4500);
    expect(
      result.days[1].currencies.find(
        (item) => item.currency === 'USD',
      )?.intercityTransportationMinor,
    ).toBe(3000);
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
              images: [
                { url: 'https://example.com/photo.jpg' },
              ],
            },
            {
              _id: new Types.ObjectId(),
              title: 'Visit Vatican Museums',
              time: undefined,
              costMinor: undefined,
              costCurrency: undefined,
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
      save: resolvedMock(undefined),
    };

    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    await service.updateActivity(
      itineraryId,
      dayId.toString(),
      activityId.toString(),
      userId,
      {
        title: 'Colosseum Guided Tour',
        time: '11:45',
        costMinor: 4500,
        costCurrency: 'EUR',
      },
    );

    expect(itinerary.days[0].activities[0].title).toBe(
      'Colosseum Guided Tour',
    );

    expect(itinerary.days[0].activities[0].description).toBe(
      'Original description',
    );
    expect(itinerary.days[0].activities[0].time).toBe('11:45');
    expect(itinerary.days[0].activities[0].costMinor).toBe(4500);
    expect(itinerary.days[0].activities[0].costCurrency).toBe('EUR');

    expect(itinerary.days[0].activities[0].images).toHaveLength(1);

    expect(itinerary.days[0].activities[1].title).toBe(
      'Visit Vatican Museums',
    );

    expect(itinerary.days[0].budgets[0].amountMinor).toBe(2500);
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
              images: [],
            },
            {
              _id: activity2Id,
              title: 'Visit Vatican Museums',
              images: [],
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
      save: resolvedMock(undefined),
    };

    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    await service.deleteActivity(
      itineraryId,
      dayId.toString(),
      activity1Id.toString(),
      userId,
    );

    expect(itinerary.days[0].activities).toHaveLength(1);

    expect(
      itinerary.days[0].activities[0]._id.toString(),
    ).toBe(activity2Id.toString());

    expect(itinerary.days[0].activities[0].title).toBe(
      'Visit Vatican Museums',
    );

    expect(itinerary.days[0].budgets[0].amountMinor).toBe(3000);
    expect(itinerary.save).toHaveBeenCalledTimes(1);
  });

  it('should use the user preferred currency when none is requested', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    findUserMock.mockResolvedValue({
      name: 'Budget owner',
      preferredCurrency: 'EUR',
      status: UserStatus.ACTIVE,
    });
    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      days: [],
      transportCosts: [
        { amountMinor: 1000, currency: 'EUR' },
      ],
    };
    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });

    const result = await service.calculateConvertedBudget(
      itineraryId,
      userId,
    );

    expect(result.targetCurrency).toBe('EUR');
    expect(findUserMock).toHaveBeenCalledWith(userId);
  });

  it('should convert expenses into the requested currency', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();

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
      exec: resolvedMock(itinerary),
    });

    getRatesMock.mockResolvedValue({
      success: true,
      base: 'EUR',
      date: '2026-11-10',
      rates: {
        USD: 1.10,
      },
    });

    const result = await service.calculateConvertedBudget(
      itineraryId,
      userId,
      'EUR',
    );

    expect(result.targetCurrency).toBe('EUR');
    expect(result.totalMinor).toBe(15000);

    expect(getRatesMock).toHaveBeenCalledWith('EUR');
    expect(getRatesMock).toHaveBeenCalledTimes(1);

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

    expect(result.rateDate).toBe('2026-11-10');
  });

  it('converts budget totals per day and category without changing the aggregate', async () => {
    const userId = new Types.ObjectId().toString();
    const itineraryId = new Types.ObjectId().toString();
    const firstDayId = new Types.ObjectId();
    const secondDayId = new Types.ObjectId();
    const itinerary = {
      ownerId: new Types.ObjectId(userId),
      days: [
        {
          _id: firstDayId,
          order: 1,
          budgets: [
            {
              category: 'food',
              amountMinor: 5500,
              currency: 'USD',
            },
          ],
          activities: [],
        },
        {
          _id: secondDayId,
          order: 2,
          budgets: [
            {
              category: 'accommodation',
              amountMinor: 10000,
              currency: 'EUR',
            },
          ],
          activities: [
            { costMinor: 2000, costCurrency: 'EUR' },
          ],
        },
      ],
      transportCosts: [
        {
          dayId: secondDayId,
          amountMinor: 1000,
          currency: 'EUR',
        },
      ],
    };
    findByIdMock.mockReturnValue({
      exec: resolvedMock(itinerary),
    });
    getRatesMock.mockResolvedValue({
      success: true,
      base: 'EUR',
      date: '2026-11-19',
      rates: { USD: 1.1 },
    });

    const result = await service.calculateConvertedBudget(
      itineraryId,
      userId,
      'EUR',
    );

    expect(result.totalMinor).toBe(18000);
    expect(result.days).toEqual([
      {
        dayId: firstDayId.toString(),
        order: 1,
        totalMinor: 5000,
        categories: {
          foodMinor: 5000,
          accommodationMinor: 0,
          localTransportationMinor: 0,
          activitiesMinor: 0,
          intercityTransportationMinor: 0,
        },
      },
      {
        dayId: secondDayId.toString(),
        order: 2,
        totalMinor: 13000,
        categories: {
          foodMinor: 0,
          accommodationMinor: 10000,
          localTransportationMinor: 0,
          activitiesMinor: 2000,
          intercityTransportationMinor: 1000,
        },
      },
    ]);
    expect(result.categoryTotals).toEqual({
      foodMinor: 5000,
      accommodationMinor: 10000,
      localTransportationMinor: 0,
      activitiesMinor: 2000,
      intercityTransportationMinor: 1000,
    });
    expect(result.rateDate).toBe('2026-11-19');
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
      exec: resolvedMock(itinerary),
    });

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
      exec: resolvedMock(itinerary),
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
