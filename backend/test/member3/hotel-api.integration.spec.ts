import request from 'supertest';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { getModelToken } from '@nestjs/mongoose';
import { Refund, RefundReason, RefundStatus } from '../../src/refunds/schemas/refund.schema';
import { Test } from '@nestjs/testing';
import { MongooseModule } from '@nestjs/mongoose';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { createMember3Fixture, seedInventory } from './member3-fixture';
import { HotelsModule } from '../../src/hotels/hotels.module';
import { HotelBookingsModule } from '../../src/hotel-bookings/hotel-bookings.module';
import { BookingReconcilerService } from '../../src/hotel-bookings/booking-reconciler.service';
import type { BookingStatus } from '../../src/hotels/hotel.types';

describe('hotel HTTP and Swagger contract', () => {
  let f: Awaited<ReturnType<typeof createMember3Fixture>>,
    seed: Awaited<ReturnType<typeof seedInventory>>,
    countryId: string,
    cityId: string;
  const input = () => ({
    hotelId: seed.hotelId.toString(),
    checkIn: '2026-12-01',
    checkOut: '2026-12-03',
    rooms: [{ roomId: seed.rooms[0].id, adults: 1, childrenAges: [] }],
  });
  const profile = () => ({
    name: 'New hotel',
    address: 'Cairo',
    description: '',
    cityId,
    countryId,
    photoIds: [],
    starClass: 4,
    amenities: [],
    timeZone: 'Africa/Cairo',
    checkInTime: '14:00',
    checkOutTime: '12:00',
    tiers: [],
  });
  beforeAll(async () => {
    f = await createMember3Fixture();
  });
  afterAll(async () => {
    await f?.close();
  });
  beforeEach(async () => {
    for (const m of [
      f.tx.hotels,
      f.tx.rooms,
      f.tx.bookings,
      f.tx.locks,
      f.tx.availability,
    ])
      await m.collection.deleteMany({});
    f.setNow('2026-11-13T10:00:00Z');
    seed = await seedInventory(f, [2, 2, 2, 2]);
    const hotel = await f.tx.hotels.findById(seed.hotelId).orFail();
    countryId = hotel.countryId.toString();
    cityId = hotel.cityId.toString();
    f.assignments.set(
      seed.moderator.userId.toString(),
      seed.hotelId.toString(),
    );
    f.setActor(seed.actor);
  });
  it('exposes recorded refund status only through authorized booking details', async () => {
    const http = request(f.app.getHttpServer());
    const booking = await http.post('/api/hotel-bookings')
      .set('Idempotency-Key', 'refund-detail')
      .send(input()).expect(201);
    const model = f.module.get<Model<Refund>>(getModelToken(Refund.name));
    const fields = {
      bookingType: 'hotel', bookingId: booking.body.id, userId: seed.actor.userId,
      paymentId: new Types.ObjectId(), amountMinor: 100, currency: 'USD',
      reason: RefundReason.LATE_PAYMENT, status: RefundStatus.PENDING,
      stripeRefundId: 're_fixture',
    };
    const refund = await model.create(fields);
    // A refund for another booking type or owner must not leak into this detail.
    await model.create({ ...fields, bookingType: 'flight' });
    await model.create({ ...fields, userId: new Types.ObjectId() });
    for (const status of [RefundStatus.PENDING, RefundStatus.FAILED, RefundStatus.REFUNDED]) {
      await model.updateOne({ _id: refund._id }, { $set: { status } });
      const detail = await http.get('/api/hotel-bookings/' + booking.body.id).expect(200);
      expect(detail.body.refunds).toEqual([{
        id: String(refund._id), status, reason: RefundReason.LATE_PAYMENT,
        amountMinor: 100, currency: 'USD',
      }]);
    }
    f.setActor({ userId: new Types.ObjectId(), role: 'traveler' });
    await http.get('/api/hotel-bookings/' + booking.body.id).expect(404);
    f.setActor({ userId: new Types.ObjectId(), role: 'admin' });
    const admin = await http.get('/api/hotel-bookings/' + booking.body.id).expect(200);
    expect(admin.body.refunds[0].status).toBe(RefundStatus.REFUNDED);
  });
  it('enforces public, owner, moderator and administrator boundaries', async () => {
    const http = request(f.app.getHttpServer());
    f.setActor(null);
    await http
      .get('/api/hotels/search')
      .query({
        countryId,
        checkIn: '2026-12-01',
        checkOut: '2026-12-03',
        guests: 1,
      })
      .expect(200);
    await http.get('/api/hotels/' + seed.hotelId).expect(200);
    const dates = { checkIn: '2026-12-01', checkOut: '2026-12-03' };
    const firstPage = await http
      .get(`/api/hotels/${seed.hotelId}/rooms/available`)
      .query(dates)
      .expect(200);
    expect(firstPage.body).toMatchObject({ total: 4, page: 1, limit: 10 });
    expect(firstPage.body.items).toHaveLength(4);
    const secondPage = await http
      .get(`/api/hotels/${seed.hotelId}/rooms/available`)
      .query({ ...dates, page: 2, limit: 3 })
      .expect(200);
    expect(secondPage.body).toMatchObject({ total: 4, page: 2, limit: 3 });
    expect(secondPage.body.items.map((r: { id: string }) => r.id)).toEqual([
      seed.rooms[3].id,
    ]);
    await http
      .get(`/api/hotels/${seed.hotelId}/rooms/available`)
      .query({ ...dates, limit: 51 })
      .expect(400);
    await http.get('/api/hotel-bookings').expect(401);
    f.setActor(seed.actor);
    await http.post('/api/hotels').send(profile()).expect(403);
    const booking = await http
      .post('/api/hotel-bookings')
      .set('Idempotency-Key', 'http')
      .send(input())
      .expect(201);
    const detail = await http.get('/api/hotel-bookings/' + booking.body.id).expect(200);
    expect(detail.body.refunds).toEqual([]);
    f.setActor({ userId: new Types.ObjectId(), role: 'traveler' });
    await http.get('/api/hotel-bookings/' + booking.body.id).expect(404);
    f.setActor(seed.moderator);
    const calendarPath = `/api/hotels/${seed.hotelId}/availability`;
    const calendarDates = { checkIn: '2026-12-01', checkOut: '2026-12-05' };
    const calendar = await http.get(calendarPath).query(calendarDates).expect(200);
    expect(calendar.body).toHaveLength(10);
    expect(calendar.headers['x-total-count']).toBe('16');
    const calendarNext = await http.get(calendarPath).query({ ...calendarDates, page: 2 }).expect(200);
    expect(calendarNext.body).toHaveLength(6);
    const reservations = await http
      .get(`/api/hotels/${seed.hotelId}/reservations`)
      .expect(200);
    expect(reservations.body).toMatchObject({ total: 1, page: 1, limit: 10 });
    expect(reservations.body.items[0]).toMatchObject({
      id: booking.body.id,
      guestName: 'Guest ' + seed.actor.userId.toString(),
      checkIn: '2026-12-01',
      checkOut: '2026-12-03',
      status: 'pending',
    });
    f.setActor({ userId: new Types.ObjectId(), role: 'hotel_moderator' });
    await http.get(`/api/hotels/${seed.hotelId}/reservations`).expect(403);
    f.setActor({ userId: new Types.ObjectId(), role: 'admin' });
    await http.post('/api/hotels').send(profile()).expect(201);
    await http.get('/api/hotel-bookings/' + booking.body.id).expect(200);
  });
  it('rejects forged purchase fields and malformed inputs without side effects', async () => {
    const http = request(f.app.getHttpServer());
    for (const field of ['ownerId', 'paid', 'status', 'total'])
      await http
        .post('/api/hotel-bookings')
        .set('Idempotency-Key', field)
        .send({ ...input(), [field]: field === 'total' ? 1 : 'forged' })
        .expect(400);
    await http.get('/api/hotels/not-an-id').expect(400);
    await http
      .post('/api/hotel-bookings')
      .set('Idempotency-Key', 'bad-date')
      .send({ ...input(), checkIn: '2026-02-29' })
      .expect(400);
    await http
      .get('/api/hotels/search')
      .query({
        countryId,
        checkIn: '2026-12-01',
        checkOut: '2026-12-03',
        guests: 1,
        page: 0,
      })
      .expect(400);
    await http
      .get('/api/hotel-bookings')
      .query({ group: 'unknown' })
      .expect(400);
    await http
      .get(`/api/hotels/${seed.hotelId}`)
      .query({ checkIn: '' })
      .expect(400);
    f.setActor(seed.moderator);
    await http
      .patch(`/api/hotels/${seed.hotelId}/rooms/${seed.rooms[0].id}`)
      .send({ nightlyPrice: 1.5 })
      .expect(400);
    await http
      .patch(`/api/hotels/${seed.hotelId}/rooms/${seed.rooms[0].id}`)
      .send({ active: null })
      .expect(400);
    expect(await f.tx.bookings.countDocuments()).toBe(0);
  });
  it('publishes explicit request/response schemas and no public confirmation bypass', async () => {
    const doc = SwaggerModule.createDocument(
      f.app,
      new DocumentBuilder().setTitle('Member 3 isolated API').build(),
    );
    for (const path of [
      '/api/hotels/search',
      '/api/hotels/{id}/rooms/available',
      '/api/hotels/{id}/reservations',
      '/api/hotel-bookings',
      '/api/hotel-bookings/{id}/cancel',
    ])
      expect(doc.paths[path]).toBeDefined();
    expect(doc.components?.schemas?.CreateBookingDto).toHaveProperty(
      'properties.rooms',
    );
    expect(doc.components?.schemas?.BookingResponseDto).toHaveProperty(
      'properties.status',
    );
    expect(doc.components?.schemas?.HotelReservationDto).toHaveProperty(
      'properties.guestName',
    );
    expect(doc.components?.schemas?.AvailableRoomsPageDto).toHaveProperty(
      'properties.items',
    );
    const schemas = doc.components?.schemas as Record<string, any>;
    expect(schemas.BookingTermsResponseDto.properties).toHaveProperty('rooms');
    expect(schemas.BookingTermsResponseDto.properties).toHaveProperty('tiers');
    expect(schemas.RoomSnapshotResponseDto.properties).toHaveProperty(
      'nightlyPrice',
    );
    expect(JSON.stringify(schemas.BookingResponseDto.properties.terms)).toContain(
      '#/components/schemas/BookingTermsResponseDto',
    );
    await request(f.app.getHttpServer())
      .post('/api/hotel-bookings/confirm')
      .send({ paid: true })
      .expect(404);
  });
  it('returns and lists availability range IDs so moderators can edit and remove them through HTTP', async () => {
    f.setActor(seed.moderator);
    const http = request(f.app.getHttpServer()),
      path = `/api/hotels/${seed.hotelId}/rooms/${seed.rooms[0].id}/availability`;
    const created = await http
      .post(path)
      .send({ kind: 'blocked', start: '2026-12-10', end: '2026-12-11' })
      .expect(201);
    expect(created.body.id).toMatch(/^[a-f\d]{24}$/);
    await http
      .patch(path)
      .send({
        rangeId: created.body.id,
        kind: 'blocked',
        start: '2026-12-11',
        end: '2026-12-12',
      })
      .expect(200);
    const listed = await http.get(path).expect(200);
    expect(listed.headers['x-page-size']).toBe('10');
    const first = await http.get(path).query({ page: 1, limit: 1 }).expect(200);
    expect(first.body).toHaveLength(1);
    expect(Number(first.headers['x-total-count'])).toBe(listed.body.length);
    await http.get(path).query({ limit: 11 }).expect(400);
    expect(
      listed.body.find((r: { id: string }) => r.id === created.body.id).start,
    ).toBe('2026-12-11');
    await http
      .patch(path)
      .send({ rangeId: created.body.id, remove: true })
      .expect(200);
    expect(
      (await http.get(path).expect(200)).body.some(
        (r: { id: string }) => r.id === created.body.id,
      ),
    ).toBe(false);
  });
  it('accepts fractional refund percentages while keeping monetary amounts integral', async () => {
    f.setActor(seed.moderator);
    const result = await request(f.app.getHttpServer())
      .put(`/api/hotels/${seed.hotelId}/policies`)
      .send({
        checkInTime: '14:00',
        checkOutTime: '12:00',
        tiers: [{ daysBefore: 2, refundPercent: 50.5 }],
      })
      .expect(200);
    expect(result.body.tiers[0].refundPercent).toBe(50.5);
  });
  it('fails closed on unbound identity and serves unrated hotel details through Member 6 reviews', async () => {
    const module = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(f.uri),
        HotelsModule,
        HotelBookingsModule,
      ],
    })
      .overrideProvider(BookingReconcilerService)
      .useValue({})
      .compile();
    const app = module.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    try {
      await request(app.getHttpServer())
        .get('/api/hotel-bookings')
        .set('Cookie', 'session=forged')
        .expect(503);
      const detail = await request(app.getHttpServer())
        .get('/api/hotels/' + seed.hotelId)
        .expect(200);
      expect(detail.body.rating).toEqual({ average: null, count: 0 });
    } finally {
      await app.close();
    }
  });
  it('groups owned bookings completely and filters groups before pagination', async () => {
    const rows: {
      key: string;
      status: BookingStatus;
      start: string;
      end: string;
      nights: string[];
      room: number;
      overdue?: boolean;
      other?: boolean;
    }[] = [
      {
        key: 'live',
        status: 'pending',
        start: '2026-12-01',
        end: '2026-12-02',
        nights: ['2026-12-01'],
        room: 0,
      },
      {
        key: 'overdue',
        status: 'pending',
        start: '2026-12-02',
        end: '2026-12-03',
        nights: ['2026-12-02'],
        room: 0,
        overdue: true,
      },
      {
        key: 'future',
        status: 'confirmed',
        start: '2026-12-03',
        end: '2026-12-04',
        nights: ['2026-12-03'],
        room: 0,
      },
      {
        key: 'ongoing',
        status: 'confirmed',
        start: '2026-11-12',
        end: '2026-11-14',
        nights: ['2026-11-12', '2026-11-13'],
        room: 1,
      },
      {
        key: 'checkout',
        status: 'confirmed',
        start: '2026-11-12',
        end: '2026-11-13',
        nights: ['2026-11-12'],
        room: 2,
      },
      {
        key: 'complete-due',
        status: 'confirmed',
        start: '2026-11-10',
        end: '2026-11-12',
        nights: ['2026-11-10', '2026-11-11'],
        room: 3,
      },
      {
        key: 'completed',
        status: 'completed',
        start: '2026-11-05',
        end: '2026-11-06',
        nights: ['2026-11-05'],
        room: 0,
      },
      {
        key: 'cancelled',
        status: 'cancelled',
        start: '2026-12-06',
        end: '2026-12-07',
        nights: ['2026-12-06'],
        room: 0,
      },
      {
        key: 'expired',
        status: 'expired',
        start: '2026-12-07',
        end: '2026-12-08',
        nights: ['2026-12-07'],
        room: 0,
      },
      {
        key: 'other',
        status: 'pending',
        start: '2026-12-08',
        end: '2026-12-09',
        nights: ['2026-12-08'],
        room: 0,
        other: true,
      },
    ];
    const ids = new Map<string, string>();
    await f.tx.availability.updateMany({}, { start: '2026-11-01' });
    for (const row of rows) {
      const room = seed.rooms[row.room],
        id = new Types.ObjectId();
      ids.set(row.key, id.toString());
      await f.tx.bookings.create({
        _id: id,
        ownerId: row.other ? new Types.ObjectId() : seed.actor.userId,
        hotelId: seed.hotelId,
        roomIds: [room._id],
        checkIn: row.start,
        checkOut: row.end,
        guestCount: 1,
        total: row.nights.length * room.nightlyPrice,
        currency: 'EGP',
        status: row.status,
        holdExpiresAt: new Date(
          row.overdue ? '2026-11-13T09:59:00Z' : '2026-11-13T10:10:00Z',
        ),
        createdAt: new Date('2026-11-01T10:00:00Z'),
        idempotencyKey: row.key,
        requestHash: row.key,
        terms: {
          hotelName: 'Hotel',
          address: 'Cairo',
          timeZone: 'Africa/Cairo',
          checkInTime: '14:00',
          checkOutTime: '12:00',
          tiers: [],
          policyVersion: 1,
          rooms: [
            {
              roomId: room.id,
              roomNumber: room.roomNumber,
              type: room.type,
              beds: room.beds,
              occupancy: room.occupancy,
              nightlyPrice: room.nightlyPrice,
              adults: 1,
              childrenAges: [],
            },
          ],
        },
        ...(row.status !== 'pending' && row.status !== 'expired'
          ? {
              reference: 'HTL-' + id,
              paymentId: 'payment-' + id,
              acceptedAt: new Date('2026-11-01T10:00:00Z'),
            }
          : {}),
      });
      if (row.status === 'pending' || row.status === 'confirmed')
        await f.tx.locks.insertMany(
          row.nights.map((localDate) => ({
            roomId: room._id,
            localDate,
            bookingId: id,
          })),
        );
    }
    const http = request(f.app.getHttpServer()),
      all = await http.get('/api/hotel-bookings').expect(200);
    expect(all.body.groupCounts).toEqual({
      upcoming: 4,
      past: 4,
      cancelled: 1,
    });
    expect(all.body.total).toBe(9);
    const listed = Object.values(all.body.groups).flat() as {
      id: string;
      status: string;
    }[];
    expect(new Set(listed.map((b) => b.id)).size).toBe(9);
    expect(listed.map((b) => b.id)).not.toContain(ids.get('other'));
    expect(
      all.body.groups.past.find(
        (b: { id: string }) => b.id === ids.get('overdue'),
      ).status,
    ).toBe('expired');
    const page = await http
      .get('/api/hotel-bookings')
      .query({ group: 'past', page: 2, limit: 1 })
      .expect(200);
    expect(page.body.total).toBe(4);
    expect(page.body.groups.past[0].id).toBe(ids.get('overdue'));
    expect(page.body.groupCounts).toEqual(all.body.groupCounts);
  });
});
