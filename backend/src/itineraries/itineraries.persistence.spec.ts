
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';

import {
  MongooseModule,
  getModelToken,
} from '@nestjs/mongoose';

import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { jest } from '@jest/globals';

import { ItinerariesService } from './itineraries.service';
import { ExchangeRatesService } from './exchange-rates.service';
import { MediaService } from '../media/media.service';
import { UsersService } from '../users/users.service';
import { Country, CountrySchema } from '../reference/schemas/country.schema';
import { City, CitySchema } from '../reference/schemas/city.schema';
import { AirportsService } from '../flights/airports.service';

import {
  Itinerary,
  ItinerarySchema,
} from './schemas/itinerary.schema';

import { BudgetCategory } from './schemas/budget-entry.schema';
import { ItineraryVisibility } from './schemas/itinerary.schema';
import { BadRequestException } from '@nestjs/common';

describe('Itineraries MongoDB persistence', () => {
  const findUserMock = jest.fn<
    (userId: string) => Promise<{ preferredCurrency: string }>
  >();

  let mongoServer: MongoMemoryServer;
  let moduleRef: TestingModule;
  let service: ItinerariesService;
  let itineraryModel: Model<Itinerary>;
  let countryModel: Model<Country>;
  let cityModel: Model<City>;

  beforeAll(async () => {
    // Start a temporary MongoDB database
    mongoServer = await MongoMemoryServer.create();

    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(mongoServer.getUri()),

        MongooseModule.forFeature([
          {
            name: Itinerary.name,
            schema: ItinerarySchema,
          },
          { name: Country.name, schema: CountrySchema },
          { name: City.name, schema: CitySchema },
        ]),
      ],
      providers: [
        ItinerariesService,
        {
          provide: MediaService,
          useValue: {},
        },
        {
          provide: ExchangeRatesService,
          useValue: {
            getRates: jest.fn(),
          },
        },
        {
          provide: UsersService,
          useValue: {
            findById: findUserMock.mockResolvedValue({
              preferredCurrency: 'EUR',
            }),
          },
        },
        {
          provide: AirportsService,
          useValue: {},
        },
      ],
    }).compile();

    service = moduleRef.get(ItinerariesService);

    itineraryModel = moduleRef.get<Model<Itinerary>>(
      getModelToken(Itinerary.name),
    );
    countryModel = moduleRef.get<Model<Country>>(
      getModelToken(Country.name),
    );
    cityModel = moduleRef.get<Model<City>>(
      getModelToken(City.name),
    );
  }, 120000);

  afterAll(async () => {
    await moduleRef?.close();
    await mongoServer?.stop();
  });

  async function createReferenceCity() {
    const country = await countryModel.create({
      code: `TC${new Types.ObjectId().toString().toUpperCase()}`,
      name: 'Test Country',
      currency: 'EUR',
    });
    const city = await cityModel.create({
      code: `city-${new Types.ObjectId().toString()}`,
      name: 'Test City',
      countryCode: country.code,
      country: country._id,
    });
    return { country, city };
  }

  it('should persist itinerary, day, activity and budget', async () => {
    const userId = new Types.ObjectId().toString();
    const { country, city } = await createReferenceCity();

    // 1. Create an itinerary
    const created = await service.create(
  {
    title: 'Italy Trip',
    startDate: '2026-12-10',
    countryIds: [country._id.toString()],
  },
  userId,
);

    const itineraryId = created._id.toString();

    // 2. Add a day
    await service.addDay(
      itineraryId,
      userId,
      { cityId: city._id.toString() },
    );

    // Reload the itinerary from MongoDB
    const withDay = await itineraryModel.findById(
      itineraryId,
    ).exec();

    expect(withDay).not.toBeNull();

    if (!withDay) {
      throw new Error('Itinerary was not saved');
    }

    expect(withDay.days).toHaveLength(1);

    const day = withDay.days[0] as
      (typeof withDay.days)[number] & {
        _id: Types.ObjectId;
      };

    const dayId = day._id.toString();

    // 3. Add an activity
    await service.addActivity(
      itineraryId,
      dayId,
      userId,
      {
        title: 'Visit Colosseum',
        time: '10:15',
        costMinor: 3200,
        costCurrency: 'EUR',
      },
    );

    // 4. Add a budget entry
    await service.addBudgetEntry(
      itineraryId,
      dayId,
      userId,
      {
        category: BudgetCategory.FOOD,
        amountMinor: 2500,
        currency: 'EUR',
      },
    );

    // 5. Read everything from MongoDB again
    const saved = await itineraryModel.findById(
      itineraryId,
    ).exec();

    expect(saved).not.toBeNull();
    expect(saved?.title).toBe('Italy Trip');
    expect(saved?.ownerId.toString()).toBe(userId);

    expect(saved?.days).toHaveLength(1);
    expect(saved?.days[0].order).toBe(1);

    expect(saved?.days[0].activities[0].title)
      .toBe('Visit Colosseum');
    expect(saved?.days[0].activities[0].time)
      .toBe('10:15');
    expect(saved?.days[0].activities[0].costMinor)
      .toBe(3200);
    expect(saved?.days[0].activities[0].costCurrency)
      .toBe('EUR');

    expect(saved?.days[0].budgets[0].amountMinor)
      .toBe(2500);

    expect(saved?.days[0].budgets[0].currency)
      .toBe('EUR');
  });

  it('should persist the transport mode on a new expense', async () => {
    const userId = new Types.ObjectId().toString();
    const { country, city } = await createReferenceCity();
    const created = await service.create(
      {
        title: 'Rail trip',
        startDate: '2026-12-10',
        countryIds: [country._id.toString()],
      },
      userId,
    );
    await service.addDay(created._id.toString(), userId, {
      cityId: city._id.toString(),
    });
    const itineraryWithDay = await itineraryModel
      .findById(created._id)
      .exec();
    if (!itineraryWithDay) {
      throw new Error('Itinerary was not saved');
    }
    const dayId = (
      itineraryWithDay.days[0] as
        (typeof itineraryWithDay.days)[number] & {
          _id: Types.ObjectId;
        }
    )._id.toString();

    const { city: destination } = await createReferenceCity();
    await service.addTransportCost(
      created._id.toString(),
      userId,
      {
        dayId,
        fromCityId: city._id.toString(),
        toCityId: destination._id.toString(),
        mode: 'train',
        amountMinor: 2400,
        currency: 'EUR',
      },
    );

    const saved = await itineraryModel.findById(created._id).exec();
    expect(saved?.transportCosts[0].mode).toBe('train');
  });

  it('clones notes and remaps transport day IDs, preserving independent budgets', async () => {
    const owner = new Types.ObjectId().toString();
    const cloner = new Types.ObjectId().toString();
    const { country, city } = await createReferenceCity();
    const { city: destination } = await createReferenceCity();
    const source = await service.create({
      title: 'Public trip', startDate: '2026-12-10',
      countryIds: [country._id.toString()],
      visibility: ItineraryVisibility.PUBLIC,
    }, owner);
    const withDay = await service.addDay(source._id.toString(), owner, {
      cityId: city._id.toString(), notes: 'Keep these notes',
    });
    const originalDayId = (withDay.days[0] as
      typeof withDay.days[number] & { _id: Types.ObjectId })._id.toString();
    await service.addTransportCost(source._id.toString(), owner, {
      dayId: originalDayId, fromCityId: city._id.toString(),
      toCityId: destination._id.toString(), mode: 'train',
      amountMinor: 2400, currency: 'EUR',
    });
    const clone = await service.clonePublicItinerary(source._id.toString(), cloner);
    const clonedDayId = (clone.days[0] as
      typeof clone.days[number] & { _id: Types.ObjectId })._id.toString();
    expect(clonedDayId).not.toBe(originalDayId);
    expect(clone.days[0].notes).toBe('Keep these notes');
    expect(clone.transportCosts[0].dayId?.toString()).toBe(clonedDayId);
    expect(clone.visibility).toBe(ItineraryVisibility.PRIVATE);
    expect(clone.originalOwnerId?.toString()).toBe(owner);
    const budget = await service.calculateBudget(clone._id.toString(), cloner);
    expect(budget.days[0].currencies[0].totalMinor).toBe(2400);
    await service.deleteDay(clone._id.toString(), clonedDayId, cloner);
    const after = await service.calculateBudget(clone._id.toString(), cloner);
    expect(after.currencies).toEqual([]);
    const original = await itineraryModel.findById(source._id).exec();
    expect(original?.transportCosts[0].dayId?.toString()).toBe(originalDayId);
    expect(original?.days[0].notes).toBe('Keep these notes');
  });

  it('rejects nonexistent transport cities and unsupported expense currencies', async () => {
    const owner = new Types.ObjectId().toString();
    const { country, city } = await createReferenceCity();
    const { city: destination } = await createReferenceCity();
    const trip = await service.create({
      title: 'Validation trip', startDate: '2026-12-10',
      countryIds: [country._id.toString()],
    }, owner);
    const id = trip._id.toString();
    const withDay = await service.addDay(id, owner, { cityId: city._id.toString() });
    const dayId = (withDay.days[0] as
      typeof withDay.days[number] & { _id: Types.ObjectId })._id.toString();
    const transport = {
      dayId, fromCityId: city._id.toString(), toCityId: destination._id.toString(),
      mode: 'train', amountMinor: 100, currency: 'EUR',
    };
    await expect(service.addTransportCost(id, owner, {
      ...transport, toCityId: new Types.ObjectId().toString(),
    })).rejects.toThrow(BadRequestException);
    await expect(service.addTransportCost(id, owner, {
      ...transport, currency: 'ZZZ',
    })).rejects.toThrow(BadRequestException);
    await expect(service.addBudgetEntry(id, dayId, owner, {
      category: BudgetCategory.FOOD, amountMinor: 100, currency: 'ZZZ',
    })).rejects.toThrow(BadRequestException);
    await expect(service.addActivity(id, dayId, owner, {
      title: 'Invalid currency', costMinor: 100, costCurrency: 'ZZZ',
    })).rejects.toThrow(BadRequestException);
    const saved = await itineraryModel.findById(id).exec();
    expect(saved?.transportCosts).toHaveLength(0);
    expect(saved?.days[0].activities).toHaveLength(0);
    expect(saved?.days[0].budgets).toHaveLength(0);
  });
});
