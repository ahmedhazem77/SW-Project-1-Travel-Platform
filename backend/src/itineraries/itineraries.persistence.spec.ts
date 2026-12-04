import { Report, ReportSchema } from '../reports/schemas/report.schema';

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
import { ReferenceLookupService } from '../reference/reference-lookup.service';
import { CurrencyService } from '../reference/currency.service';
import { Country, CountrySchema } from '../reference/schemas/country.schema';
import { City, CitySchema } from '../reference/schemas/city.schema';
import { AirportsService } from '../flights/airports.service';

import {
  Itinerary,
  ItinerarySchema,
} from './schemas/itinerary.schema';

import { BudgetCategory } from './schemas/budget-entry.schema';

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
          { name: Report.name, schema: ReportSchema },
        ]),
      ],
      providers: [
        ItinerariesService,
        ReferenceLookupService,
        CurrencyService,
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
    const { city: otherCity } = await createReferenceCity();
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

    await service.addTransportCost(
      created._id.toString(),
      userId,
      {
        dayId,
        fromCityId: city._id.toString(),
        toCityId: otherCity._id.toString(),
        mode: 'train',
        amountMinor: 2400,
        currency: 'EUR',
      },
    );

    const saved = await itineraryModel.findById(created._id).exec();
    expect(saved?.transportCosts[0].mode).toBe('train');
  });

  it('keeps exactly 60 days when two addDay calls race at 59 days', async () => {
    const userId = new Types.ObjectId().toString();
    const { country, city } = await createReferenceCity();
    const created = await service.create(
      {
        title: 'Long trip',
        startDate: '2026-12-10',
        countryIds: [country._id.toString()],
      },
      userId,
    );
    const itineraryId = created._id.toString();
    for (let i = 0; i < 59; i += 1) {
      await service.addDay(itineraryId, userId, { cityId: city._id.toString() });
    }

    const results = await Promise.allSettled([
      service.addDay(itineraryId, userId, { cityId: city._id.toString() }),
      service.addDay(itineraryId, userId, { cityId: city._id.toString() }),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    const saved = await itineraryModel.findById(itineraryId).exec();
    expect(saved?.days).toHaveLength(60);
    expect(saved?.days.map((d) => d.order)).toEqual(
      Array.from({ length: 60 }, (_, n) => n + 1),
    );
  }, 60000);
});
