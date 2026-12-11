import { getModelToken } from '@nestjs/mongoose';
import type { INestApplication } from '@nestjs/common';
import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import request from 'supertest';
import { Refund, RefundReason, RefundStatus } from '../../src/refunds/schemas/refund.schema';
import { Airport } from '../../src/flights/schemas/airport.schema';
import { formatLocalIso } from '../../src/flights/time';
import { createFlightModule, startMongo, TestIdentity } from './member2-fixture';

const DAY = 86_400_000;

describe('Flight HTTP API', () => {
  let mongo: Awaited<ReturnType<typeof startMongo>>;
  let open: INestApplication; // no identity adapter: protected routes must fail closed
  let app: INestApplication; // with the test identity
  const identity = new TestIdentity();

  const as = (role: string, id = new Types.ObjectId().toHexString(), extra: Record<string, string> = {}) => ({
    'x-test-user': id,
    'x-test-role': role,
    ...extra,
  });

  beforeAll(async () => {
    mongo = await startMongo();
    const uri = mongo.getUri('flights_http');
    const openModule = await createFlightModule(uri);
    open = openModule.createNestApplication();
    await open.init();
    const appModule = await createFlightModule(uri, { identity });
    app = appModule.createNestApplication();
    await app.init();
    await appModule.get<Model<Airport>>(getModelToken(Airport.name)).create([
      { iataCode: 'CAI', name: 'Cairo International', city: 'Cairo', country: 'Egypt', timezone: 'Africa/Cairo' },
      { iataCode: 'LHR', name: 'Heathrow', city: 'London', country: 'United Kingdom', timezone: 'Europe/London' },
    ]);
  });

  afterAll(async () => {
    await open?.close();
    await app?.close();
    await mongo?.stop();
  });

  it('public routes work without signing in', async () => {
    const res = await request(open.getHttpServer()).get('/airports?q=cairo').expect(200);
    expect(res.body.items[0]).toMatchObject({ iataCode: 'CAI', timezone: 'Africa/Cairo' });
    await request(open.getHttpServer()).get('/flights/search?origin=CAI').expect(400); // destination and date missing
    await request(open.getHttpServer()).get('/flights/not-an-id').expect(400);
  });

  it('protected routes answer 503 while the identity adapter is missing', async () => {
    const res = await request(open.getHttpServer())
      .post('/flight-bookings/hold')
      .set(as('traveler'))
      .send({})
      .expect(503);
    expect(res.body.message).toMatch(/identity/);
    await request(open.getHttpServer()).get('/flight-bookings').expect(503);
  });

  it('checks sign in, role and input', async () => {
    const server = app.getHttpServer();
    await request(server).get('/flight-bookings').expect(401);
    await request(server).post('/airlines').set(as('traveler')).send({ name: 'X', code: 'XX' }).expect(403);
    await request(server).post('/flights').set(as('traveler')).send({}).expect(403);
    await request(server).get('/flights/' + new Types.ObjectId().toHexString() + '/bookings').set(as('traveler')).expect(403);
    await request(server).post('/airlines').set(as('admin')).send({ name: 'X', code: 'TOOLONG' }).expect(400);
    await request(server).post('/airlines').set(as('admin')).send({ name: 'X', code: 'XX', hacked: true }).expect(400);
    await request(server).post('/flight-bookings/hold').set(as('traveler')).send({ ownerId: 'x' }).expect(400);
    await request(server).get('/flight-bookings/bad-id').set(as('traveler')).expect(400);
    await request(server).get('/flight-bookings/' + new Types.ObjectId().toHexString()).set(as('traveler')).expect(404);
  });

  it('runs the whole flow: airline, flight, search, hold, booking, moderator views', async () => {
    const server = app.getHttpServer();
    const airline = (await request(server).post('/airlines').set(as('admin')).send({ name: 'Http Air', code: 'HA' }).expect(201)).body;
    await request(server).post('/airlines').set(as('admin')).send({ name: 'Again', code: 'ha' }).expect(409);

    const modId = new Types.ObjectId().toHexString();
    identity.assignments.set(modId, airline.id);
    const mod = as('airline_moderator', modId);
    await request(server).put(`/airlines/${airline.id}/baggage-policy`).set(mod).send({ extraBagPriceMinor: 5000, maxExtraBags: 2 }).expect(200);
    const policy = await request(server)
      .put(`/airlines/${airline.id}/cancellation-policy`)
      .set(mod)
      .send({ tiers: [{ daysBeforeDeparture: 7, refundPercent: 80 }] })
      .expect(200);
    expect(policy.body.cancellationPolicy.version).toBe(1);

    const dep = new Date(Math.ceil((Date.now() + 20 * DAY) / 3_600_000) * 3_600_000);
    const created = await request(server)
      .post('/flights')
      .set(mod)
      .send({
        airlineId: airline.id,
        flightNumber: 'HA100',
        origin: 'CAI',
        destination: 'LHR',
        departureLocal: formatLocalIso(dep, 'Africa/Cairo').slice(0, 16),
        arrivalLocal: formatLocalIso(new Date(dep.getTime() + 5 * 3_600_000), 'Europe/London').slice(0, 16),
      })
      .expect(201);
    const flightId = created.body.id;
    await request(server)
      .post(`/flights/${flightId}/cabins`)
      .set(mod)
      .send({ cabinClass: 'economy', seats: 2, priceMinor: 25000, freeBags: 1, maxBagKg: 23 })
      .expect(201);

    const skipped = await request(server)
      .post('/flights')
      .set(mod)
      .send({ airlineId: airline.id, flightNumber: 'HA200', origin: 'LHR', destination: 'CAI', departureLocal: '2027-03-28T01:30', arrivalLocal: '2027-03-28T12:00' })
      .expect(400);
    expect(skipped.body.message).toMatch(/skips that time/);

    const details = await request(server).get(`/flights/${flightId}`).expect(200);
    expect(details.body.policies.cancellationTiers).toEqual([{ daysBeforeDeparture: 7, refundPercent: 80 }]);

    const date = formatLocalIso(dep, 'Africa/Cairo').slice(0, 10);
    const found = await request(server).get(`/flights/search?origin=CAI&destination=LHR&departureDate=${date}&adults=1&infants=1`).expect(200);
    expect(found.body.outbound.items[0].fromPriceMinor).toBe(27500);

    const user = as('traveler');
    const hold = await request(server)
      .post('/flight-bookings/hold')
      .set(user)
      .send({ legs: [{ flightId, cabinClass: 'economy' }], passengers: { adults: 1, children: 0, infants: 0 }, idempotencyKey: 'http-key-0001' })
      .expect(201);
    const again = await request(server)
      .post('/flight-bookings/hold')
      .set(user)
      .send({ legs: [{ flightId, cabinClass: 'economy' }], passengers: { adults: 1, children: 0, infants: 0 }, idempotencyKey: 'http-key-0001' })
      .expect(201);
    expect(again.body.id).toBe(hold.body.id);

    const booking = await request(server)
      .post('/flight-bookings')
      .set(user)
      .send({ holdId: hold.body.id, passengers: [{ fullName: 'Sara Hassan', dateOfBirth: '1995-04-12', documentNumber: 'A12345678' }] })
      .expect(201);
    expect(booking.body).toMatchObject({ status: 'pending_payment', totalPriceMinor: 25000 });
    const detail = await request(server).get(`/flight-bookings/${booking.body.id}`).set(user).expect(200);
    expect(detail.body.refunds).toEqual([]);
    await request(server).get(`/flight-bookings/${booking.body.id}/e-ticket`).set(user).expect(409);
    await request(server).get(`/flight-bookings/${booking.body.id}`).set(as('traveler')).expect(404); // someone else

    const mine = await request(server).get('/flight-bookings?group=upcoming').set(user).expect(200);
    expect(mine.body.meta.total).toBe(1);
    const theirs = await request(server).get('/flight-bookings?group=upcoming').set(as('traveler')).expect(200);
    expect(theirs.body.meta.total).toBe(0);

    const csv = await request(server).get(`/flights/${flightId}/passengers/export`).set(mod).expect(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.headers['content-disposition']).toMatch(/attachment; filename="passengers-HA100-/);
    const view = await request(server).get(`/flights/${flightId}/bookings`).set(mod).expect(200);
    expect(view.body.seatsRemaining[0]).toMatchObject({ availableSeats: 1, heldSeats: 1 });

    const cancelled = await request(server).post(`/flights/${flightId}/cancel`).set(mod).send({ reason: 'test' }).expect(200);
    expect(cancelled.body.flight.status).toBe('cancelled');

    // Simulate the stored result of compensation for a late payment.
    const refundModel = app.get<Model<Refund>>(getModelToken(Refund.name));
    const refund = await refundModel.create({
      bookingType: 'flight', bookingId: booking.body.id, userId: user['x-test-user'],
      paymentId: new Types.ObjectId(), amountMinor: 25000, currency: 'USD',
      reason: RefundReason.LATE_PAYMENT, status: RefundStatus.PENDING,
      stripeRefundId: 're_fixture',
    });
    for (const status of [RefundStatus.PENDING, RefundStatus.FAILED, RefundStatus.REFUNDED]) {
      await refundModel.updateOne({ _id: refund._id }, { $set: { status } });
      const result = await request(server).get(`/flight-bookings/${booking.body.id}`).set(user).expect(200);
      expect(result.body.refunds).toEqual([{
        id: String(refund._id), status, reason: RefundReason.LATE_PAYMENT,
        amountMinor: 25000, currency: 'USD',
      }]);
    }
    await request(server).get(`/flight-bookings/${booking.body.id}`).set(as('traveler')).expect(404);
  });
});
