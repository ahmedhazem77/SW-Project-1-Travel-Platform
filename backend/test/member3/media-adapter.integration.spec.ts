import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { createMember3Fixture } from './member3-fixture';
import { HotelsService } from '../../src/hotels/hotels.service';
import { MediaAdapter } from '../../src/hotels/adapters/media.adapter';
import {
  HOTEL_MEDIA,
  HotelDependencies,
} from '../../src/hotels/hotel-dependencies';
import type { Actor } from '../../src/hotels/hotel-dependencies';
import { MediaAsset } from '../../src/media/schemas/media-asset.schema';
import { MediaService } from '../../src/media/media.service';
import type { StorageService } from '../../src/media/storage/storage.service';

describe('hotel photos through the real media lookup', () => {
  let f: Awaited<ReturnType<typeof createMember3Fixture>>;
  let hotels: HotelsService, assets: Model<MediaAsset>;
  const admin: Actor = { userId: new Types.ObjectId(), role: 'admin' },
    moderator: Actor = {
      userId: new Types.ObjectId(),
      role: 'hotel_moderator',
    };
  let hotelId: Types.ObjectId;
  const seed = async (
    mimeType: string,
    extra: Partial<MediaAsset> = {},
  ): Promise<string> =>
    (
      await assets.create({
        ownerId: moderator.userId,
        filename: new Types.ObjectId().toString() + '.bin',
        url: '/api/media/' + new Types.ObjectId().toString() + '.bin',
        mimeType,
        size: 100,
        uploadedAt: new Date(),
        ...extra,
      })
    ).id;
  const profile = (photoIds: string[]) => ({
    name: 'Hotel',
    address: 'Cairo',
    description: '',
    cityId: new Types.ObjectId().toString(),
    countryId: new Types.ObjectId().toString(),
    photoIds,
    starClass: 4,
    amenities: [],
    timeZone: 'Africa/Cairo',
    checkInTime: '14:00',
    checkOutTime: '12:00',
    tiers: [],
  });
  const photosOf = async () =>
    (await f.tx.hotels.findById(hotelId).lean())!.photos.map(
      (p: { id: string }) => p.id,
    );
  beforeAll(async () => {
    f = await createMember3Fixture({ realMedia: true });
    hotels = f.module.get(HotelsService);
    assets = f.module.get(getModelToken(MediaAsset.name));
    const hotel = await hotels.create(admin, profile([]));
    hotelId = new Types.ObjectId(hotel.id);
    f.assignments.set(moderator.userId.toString(), hotel.id);
  });
  afterAll(async () => {
    await f?.close();
  });

  it('binds HOTEL_MEDIA to the media adapter and reports it ready', () => {
    expect(f.module.get(HOTEL_MEDIA)).toBeInstanceOf(MediaAdapter);
    expect(f.module.get(HotelDependencies).readiness().media).toBe(true);
  });

  it('attaches the actor’s own JPEG and PNG uploads in request order', async () => {
    const jpeg = await seed('image/jpeg', { url: '/api/media/one.jpg' }),
      png = await seed('image/png', { url: '/api/media/two.png' });
    await expect(
      hotels.update(moderator, hotelId, { photoIds: [png, jpeg] }),
    ).resolves.toMatchObject({
      photos: [
        { id: png, url: '/api/media/two.png' },
        { id: jpeg, url: '/api/media/one.jpg' },
      ],
    });
    expect(await photosOf()).toEqual([png, jpeg]);
  });

  it('rejects types, sizes and unusable assets before anything is saved', async () => {
    const keep = await seed('image/jpeg');
    await hotels.update(moderator, hotelId, { photoIds: [keep] });
    const bad = [
      await seed('image/webp'),
      await seed('image/gif'),
      await seed('image/jpeg', { size: 5 * 1024 * 1024 + 1 }),
      await seed('image/jpeg', { size: 0 }),
      await seed('image/jpeg', { ownerId: new Types.ObjectId() }),
      await seed('image/jpeg', { ownerId: undefined }),
      await seed('image/jpeg', { deletedAt: new Date() }),
      new Types.ObjectId().toString(),
      'not-an-id',
    ];
    for (const id of bad) {
      await expect(
        hotels.update(moderator, hotelId, { photoIds: [id] }),
      ).rejects.toMatchObject({ status: 400 });
      expect(await photosOf()).toEqual([keep]);
    }
    const good = await seed('image/png');
    await expect(
      hotels.update(moderator, hotelId, { photoIds: [good, bad[4]] }),
    ).rejects.toMatchObject({ status: 400 });
    expect(await photosOf()).toEqual([keep]);
    const before = await f.tx.hotels.countDocuments();
    await expect(hotels.create(admin, profile([bad[0]]))).rejects.toMatchObject(
      { status: 400 },
    );
    expect(await f.tx.hotels.countDocuments()).toBe(before);
  });

  it('accepts the exact 5 MB limit and rejects non-canonical ids', async () => {
    const edge = await seed('image/png', { size: 5 * 1024 * 1024 });
    await expect(
      hotels.update(moderator, hotelId, { photoIds: [edge] }),
    ).resolves.toMatchObject({ photos: [{ id: edge }] });
    await expect(
      hotels.update(moderator, hotelId, { photoIds: [edge.toUpperCase()] }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      hotels.update(moderator, hotelId, { photoIds: [edge, edge] }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('lets an admin attach another user’s or an ownerless JPEG/PNG', async () => {
    const theirs = await seed('image/png', { ownerId: new Types.ObjectId() }),
      ownerless = await seed('image/jpeg', { ownerId: undefined });
    await expect(
      hotels.create(admin, profile([theirs, ownerless])),
    ).resolves.toMatchObject({ photos: [{ id: theirs }, { id: ownerless }] });
    await expect(
      hotels.create(admin, profile([await seed('image/webp')])),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('allows five photos and rejects six', async () => {
    const six = await Promise.all(
      Array.from({ length: 6 }, () => seed('image/jpeg')),
    );
    await expect(
      hotels.update(moderator, hotelId, { photoIds: six }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      hotels.update(moderator, hotelId, { photoIds: six.slice(0, 5) }),
    ).resolves.toMatchObject({ photos: expect.any(Array) });
    expect(await photosOf()).toEqual(six.slice(0, 5));
  });
  it('attaches what the real upload service stored, by uploader and type', async () => {
    const stored: string[] = [];
    const storage = {
      save: async (_buffer: Buffer, extension: string) => {
        const name = `${new Types.ObjectId().toHexString()}-0000-0000-0000.${extension}`;
        stored.push(name);
        return name;
      },
      delete: async () => {},
      open: async () => null,
    } as unknown as StorageService;
    const media = new MediaService(storage, assets);
    const file = (name: string, mimetype: string, head: number[]) => {
      const buffer = Buffer.concat([Buffer.from(head), Buffer.alloc(64)]);
      return {
        originalname: name,
        mimetype,
        size: buffer.length,
        buffer,
      } as Express.Multer.File;
    };
    const jpeg = file('a.jpg', 'image/jpeg', [0xff, 0xd8, 0xff]),
      png = file(
        'b.png',
        'image/png',
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      ),
      webp = file('c.webp', 'image/webp', [
        ...Buffer.from('RIFF'),
        0,
        0,
        0,
        0,
        ...Buffer.from('WEBP'),
      ]);
    await expect(media.saveImages([jpeg, webp], moderator.userId)).rejects.toMatchObject({ status: 415 });
    expect(stored).toHaveLength(0);
    const [uJpeg, uPng] = await media.saveImages(
      [jpeg, png],
      moderator.userId,
    );
    // A legacy asset may still exist; hotel attachment must reject it.
    const legacyWebpId = await seed('image/webp');
    await expect(
      hotels.update(moderator, hotelId, { photoIds: [uPng.id, uJpeg.id] }),
    ).resolves.toMatchObject({
      photos: [
        { id: uPng.id, url: uPng.url },
        { id: uJpeg.id, url: uJpeg.url },
      ],
    });
    await expect(
      hotels.update(moderator, hotelId, { photoIds: [legacyWebpId] }),
    ).rejects.toMatchObject({ status: 400 });
    const [other] = await media.saveImages([jpeg], new Types.ObjectId());
    await expect(
      hotels.update(moderator, hotelId, { photoIds: [other.id] }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      hotels.create(admin, profile([other.id, legacyWebpId])),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      hotels.create(admin, profile([other.id])),
    ).resolves.toMatchObject({ photos: [{ id: other.id }] });
    expect(stored).toHaveLength(3);
  });
});
