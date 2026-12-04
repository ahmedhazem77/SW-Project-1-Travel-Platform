/**
 * Real bindings (no stand-ins): comments reach Member 4's NotificationsService,
 * the e-ticket PDF is built by Member 2's FlightBookingsService, and unknown
 * authors are a 404.
 */
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import request from 'supertest';
import { FlightBooking } from '../../src/flight-bookings/schemas/flight-booking.schema';
import { A, as, B, createPost, createTestApp, TestContext } from './helpers';

const airport = (iataCode: string, timezone: string) => ({
  airportId: new Types.ObjectId(),
  iataCode,
  name: `${iataCode} Airport`,
  timezone,
});

describe('Member 6 integration bindings (e2e, real services)', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestApp({ realNotifications: true });
  });
  afterAll(() => ctx.close());

  it('I1 a comment on a post creates a real notification row for the post author', async () => {
    const post = await createPost(ctx.http, A, { status: 'published' });
    const res = await as(request(ctx.http).post(`/api/posts/${post.id}/comments`), B)
      .send({ content: 'Nice!' })
      .expect(201);
    const rows = await ctx.db.collection('notifications').find({ userId: new Types.ObjectId(A) }).toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: 'POST_COMMENTED', data: { postId: post.id, commentId: res.body.id } });
    const mine = await as(request(ctx.http).get('/api/notifications'), A).expect(200);
    expect(JSON.stringify(mine.body)).toContain('POST_COMMENTED');
  });

  describe('e-ticket PDF through the real FlightBookingsService', () => {
    let bookingId: string;
    beforeAll(async () => {
      const bookings = ctx.app.get<Model<FlightBooking>>(getModelToken(FlightBooking.name));
      const doc = new bookings({
        userId: new Types.ObjectId(A),
        bookingReference: 'TRV-REAL1',
        holdId: new Types.ObjectId(),
        status: 'confirmed',
        confirmedAt: new Date('2026-11-10T09:00:00Z'),
        legs: [
          {
            flightId: new Types.ObjectId(),
            airlineId: new Types.ObjectId(),
            airlineName: 'EgyptAir',
            airlineCode: 'MS',
            flightNumber: 'MS777',
            cabinClass: 'economy',
            seats: 1,
            origin: airport('CAI', 'Africa/Cairo'),
            destination: airport('LHR', 'Europe/London'),
            departureUtc: new Date('2026-12-20T12:30:00Z'),
            arrivalUtc: new Date('2026-12-20T17:45:00Z'),
            fareMinor: 10000,
            policy: { baggageVersion: 1, cancellationVersion: 1, freeBags: 1, maxBagKg: 23, extraBagPriceMinor: 0, maxExtraBags: 2 },
          },
        ],
        passengers: [{ type: 'adult', fullName: 'Sara Ahmed', dateOfBirth: new Date('1990-01-01'), documentNumber: 'P1' }],
      });
      await doc.save({ validateBeforeSave: false });
      bookingId = String(doc._id);
    });

    const pdf = (userId: string) =>
      as(request(ctx.http).get(`/api/flight-bookings/${bookingId}/e-ticket/pdf`), userId)
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        });

    it('I2 owner -> 200 PDF', async () => {
      const res = await pdf(A).expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });

    it("I3 another user -> refused (Member 2 answers 404 for someone else's booking), never 200", async () => {
      const res = await pdf(B);
      expect([403, 404]).toContain(res.status);
    });
  });

  it('I4 unknown author -> 404', () => request(ctx.http).get(`/api/authors/${new Types.ObjectId()}`).expect(404));
});
