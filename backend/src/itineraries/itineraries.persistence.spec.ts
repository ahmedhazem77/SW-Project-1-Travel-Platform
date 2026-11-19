
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';

import {
  MongooseModule,
  getModelToken,
} from '@nestjs/mongoose';

import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';

import { ItinerariesService } from './itineraries.service';
import { ExchangeRatesService } from './exchange-rates.service';

import {
  Itinerary,
  ItinerarySchema,
} from './schemas/itinerary.schema';

import { BudgetCategory } from './schemas/budget-entry.schema';

describe('Itineraries MongoDB persistence', () => {
  let mongoServer: MongoMemoryServer;
  let moduleRef: TestingModule;
  let service: ItinerariesService;
  let itineraryModel: Model<Itinerary>;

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
        ]),
      ],
      providers: [
        ItinerariesService,
        {
          provide: ExchangeRatesService,
          useValue: {
            getRates: jest.fn(),
          },
        },
      ],
    }).compile();

    service = moduleRef.get(ItinerariesService);

    itineraryModel = moduleRef.get<Model<Itinerary>>(
      getModelToken(Itinerary.name),
    );
  }, 120000);

  afterAll(async () => {
    await moduleRef?.close();
    await mongoServer?.stop();
  });

  it('should persist itinerary, day, activity and budget', async () => {
    const userId = new Types.ObjectId().toString();
    const cityId = new Types.ObjectId().toString();

    // 1. Create an itinerary
    const created = await service.create(
      {
        title: 'Italy Trip',
        startDate: '2026-12-10',
      },
      userId,
    );

    const itineraryId = created._id.toString();

    // 2. Add a day
    await service.addDay(
      itineraryId,
      userId,
      { cityId },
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
      { title: 'Visit Colosseum' },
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

    expect(saved?.days[0].budgets[0].amountMinor)
      .toBe(2500);

    expect(saved?.days[0].budgets[0].currency)
      .toBe('EUR');
  });
});
