import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Model, Types } from 'mongoose';
import { ConflictException } from '@nestjs/common';

import { ItineraryBookingsService } from './itinerary-bookings.service';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';

describe('ItineraryBookingsService persistence', () => {
  let mongo: MongoMemoryServer;
  let model: Model<Itinerary>;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    model = mongoose.model(
      Itinerary.name,
      ItinerarySchema,
    ) as unknown as Model<Itinerary>;
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  it('adds the activity and budget to the chosen day once', async () => {
    const owner = new Types.ObjectId();
    const it = await model.create({
      ownerId: owner,
      title: 'T',
      countryIds: [new Types.ObjectId()],
      startDate: new Date('2026-12-10'),
      days: [
        { order: 1, cityId: new Types.ObjectId() },
        { order: 2, cityId: new Types.ObjectId() },
      ],
    });
    const day2 = (it.days[1] as unknown as { _id: Types.ObjectId })._id;
    const bookingId = new Types.ObjectId();
    const service = new ItineraryBookingsService(
      model,
      { findOne: async (id: string) => model.findById(id) } as never,
      {
        findOwned: async () => ({
          status: 'confirmed',
          bookingReference: 'R',
          totalPriceMinor: 500,
          currency: 'usd',
          legs: [
            {
              flightNumber: 'X1',
              origin: { iataCode: 'A' },
              destination: { iataCode: 'B' },
            },
          ],
        }),
      } as never,
      {} as never,
    );
    const dto = {
      type: 'flight' as const,
      bookingId: String(bookingId),
      dayId: String(day2),
    };
    const out = await service.link(String(it._id), String(owner), dto);
    expect(out.days[0].activities).toHaveLength(0);
    expect(out.days[1].activities).toHaveLength(1);
    expect(out.days[1].budgets[0]).toMatchObject({
      amountMinor: 500,
      category: 'local_transportation',
    });
    await expect(
      service.link(String(it._id), String(owner), dto),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
