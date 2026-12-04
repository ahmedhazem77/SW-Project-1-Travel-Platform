import { NotFoundException } from '@nestjs/common';
import { MongooseModule, getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import type { Connection } from 'mongoose';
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
  const liveHotels = new Set([hotelId]);
  const publicItins = new Set([publicItin]);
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
            detail: jest.fn(async (id: Types.ObjectId) => {
              if (!liveHotels.has(id.toString()))
                throw new NotFoundException('Hotel not found');
              return {};
            }),
          },
        },
        {
          provide: ItinerariesService,
          useValue: {
            findPublicItinerary: jest.fn(async (id: string) => {
              if (!publicItins.has(id))
                throw new NotFoundException('Public itinerary not found');
              return {};
            }),
          },
        },
      ],
    }).compile();
    await mod.init();
    svc = mod.get(FavoritesService);
    await mod.get<Connection>(getConnectionToken()).syncIndexes();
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
    expect((await svc.list(bob)).items).toHaveLength(1);
  });

  it('lists only the caller favourites, filtered by type', async () => {
    expect((await svc.list(alice)).items.length).toBe(2);
    expect((await svc.list(alice, { type: 'hotel' })).items.map((f) => f.type)).toEqual(['hotel']);
    expect((await svc.list(new Types.ObjectId().toString())).items.length).toBe(0);
  });

  it('pages the live favourites 10 at a time (GEN-05)', async () => {
    const dan = new Types.ObjectId().toString();
    for (let i = 0; i < 12; i++) {
      const id = new Types.ObjectId().toString();
      liveHotels.add(id);
      await svc.add(dan, { type: 'hotel', targetId: id });
    }
    const first = await svc.list(dan);
    expect(first).toMatchObject({ total: 12, page: 1, limit: 10 });
    expect(first.items).toHaveLength(10);
    const second = await svc.list(dan, { page: 2 });
    expect(second.items).toHaveLength(2);
    expect(second.items.map((f) => f.id)).not.toContain(first.items[0].id);
  });

  it("404s when deleting another user's favourite, deletes own", async () => {
    const [mine] = (await svc.list(alice, { type: 'itinerary' })).items;
    await expect(svc.remove(bob, mine.id)).rejects.toBeInstanceOf(NotFoundException);
    await svc.remove(alice, mine.id);
    expect((await svc.list(alice, { type: 'itinerary' })).items).toHaveLength(0);
    await expect(svc.remove(alice, mine.id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('hides stale favourites on read but still allows deleting them', async () => {
    const carol = new Types.ObjectId().toString();
    const gone = new Types.ObjectId().toString();
    liveHotels.add(gone);
    publicItins.add(gone);
    const h = await svc.add(carol, { type: 'hotel', targetId: gone });
    const i = await svc.add(carol, { type: 'itinerary', targetId: gone });
    await svc.add(carol, { type: 'hotel', targetId: hotelId });
    liveHotels.delete(gone); // hotel removed or deactivated
    publicItins.delete(gone); // itinerary deleted or made private
    const listed = (await svc.list(carol)).items;
    expect(listed.map((f) => f.targetId)).toEqual([hotelId]);
    expect((await svc.list(carol, { type: 'itinerary' })).items).toHaveLength(0);
    await svc.remove(carol, h.id);
    await svc.remove(carol, i.id);
  });
});
