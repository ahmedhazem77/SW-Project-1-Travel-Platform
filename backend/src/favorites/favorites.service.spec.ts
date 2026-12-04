import { NotFoundException } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import { HotelsService } from '../hotels/hotels.service';
import { ItinerariesService } from '../itineraries/itineraries.service';
import { FavoritesService } from './favorites.service';
import { Favorite, FavoriteSchema } from './schemas/favorite.schema';

describe('FavoritesService', () => {
  const hotelId = new Types.ObjectId().toString();
  const publicItin = new Types.ObjectId().toString();
  const privateItin = new Types.ObjectId().toString();
  const alice = new Types.ObjectId().toString();
  const bob = new Types.ObjectId().toString();
  let mongo: MongoMemoryServer;
  let mod: TestingModule;
  let svc: FavoritesService;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    mod = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(mongo.getUri()),
        MongooseModule.forFeature([
          { name: Favorite.name, schema: FavoriteSchema },
        ]),
      ],
      providers: [
        FavoritesService,
        {
          provide: HotelsService,
          useValue: {
            exists: jest.fn(async (id: Types.ObjectId) => id.toString() === hotelId),
          },
        },
        {
          provide: ItinerariesService,
          useValue: {
            findPublicItinerary: jest.fn(async (id: string) => {
              if (id !== publicItin)
                throw new NotFoundException('Public itinerary not found');
              return {};
            }),
          },
        },
      ],
    }).compile();
    await mod.init();
    svc = mod.get(FavoritesService);
    await mod.get<import('mongoose').Connection>(
      (await import('@nestjs/mongoose')).getConnectionToken(),
    ).syncIndexes();
  });

  afterAll(async () => {
    await mod.close();
    await mongo.stop();
  });

  it('saves a hotel and a public itinerary', async () => {
    const h = await svc.add(alice, { type: 'hotel', targetId: hotelId });
    const i = await svc.add(alice, { type: 'itinerary', targetId: publicItin });
    expect(h).toMatchObject({ type: 'hotel', targetId: hotelId });
    expect(i).toMatchObject({ type: 'itinerary', targetId: publicItin });
  });

  it('rejects missing hotels and private or missing itineraries', async () => {
    await expect(
      svc.add(alice, { type: 'hotel', targetId: new Types.ObjectId().toString() }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      svc.add(alice, { type: 'itinerary', targetId: privateItin }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns the same favourite on duplicate save, even concurrently', async () => {
    const dto = { type: 'hotel' as const, targetId: hotelId };
    const [a, b, c] = await Promise.all([
      svc.add(bob, dto),
      svc.add(bob, dto),
      svc.add(bob, dto),
    ]);
    expect(b.id).toBe(a.id);
    expect(c.id).toBe(a.id);
    expect(await svc.list(bob)).toHaveLength(1);
  });

  it('lists only the caller favourites, filtered by type', async () => {
    expect((await svc.list(alice)).length).toBe(2);
    expect((await svc.list(alice, 'hotel')).map((f) => f.type)).toEqual(['hotel']);
    expect((await svc.list(new Types.ObjectId().toString())).length).toBe(0);
  });

  it("404s when deleting another user's favourite, deletes own", async () => {
    const [mine] = await svc.list(alice, 'itinerary');
    await expect(svc.remove(bob, mine.id)).rejects.toBeInstanceOf(NotFoundException);
    await svc.remove(alice, mine.id);
    expect(await svc.list(alice, 'itinerary')).toHaveLength(0);
    await expect(svc.remove(alice, mine.id)).rejects.toBeInstanceOf(NotFoundException);
  });
});
