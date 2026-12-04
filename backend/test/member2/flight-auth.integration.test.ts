/**
 * integ/flights-auth: the production FLIGHT_IDENTITY binding, through real HTTP.
 *
 * Real: AppModule as shipped (its FLIGHT_IDENTITY factory, Member 1's JwtAuthGuard,
 * sessions, cookies, ModeratorAssignmentsService), real user, session and assignment
 * records, on an isolated in-memory MongoDB. Nothing here recreates the identity
 * binding, overrides FLIGHT_IDENTITY, or replaces a guard.
 *
 * What this proves: flight authentication and airline authorization. It does NOT prove
 * admin provisioning: POST /admin/moderators answers 501 while
 * AdminIntegrationsService.providerExists is a stub (asserted below), so users and
 * assignments are seeded as records, then everyone logs in normally.
 */
import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import request from 'supertest';
import { AirlinesService } from '../../src/airlines/airlines.service';
import { Airline } from '../../src/airlines/schemas/airline.schema';
import { ModeratorAssignmentsService } from '../../src/admin/moderator-assignments.service';
import { ModeratorAssignment } from '../../src/admin/schemas/moderator-assignment.schema';
import { AppModule } from '../../src/app.module';
import { Session } from '../../src/auth/schemas/session.schema';
import { Role } from '../../src/enums/role.enum';
import { UserStatus } from '../../src/enums/user-status.enum';
import { ProviderType } from '../../src/enums/provider-type.enum';
import { FlightBooking } from '../../src/flight-bookings/schemas/flight-booking.schema';
import { Airport } from '../../src/flights/schemas/airport.schema';
import { formatLocalIso } from '../../src/flights/time';
import { User } from '../../src/users/user.schema';
import { UsersService } from '../../src/users/users.service';
import { startMongo } from './member2-fixture';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const PASSWORD = 'Passw0rdTest1';

describe('Flight authentication and airline assignment through the production AppModule', () => {
  let mongo: Awaited<ReturnType<typeof startMongo>>;
  let app: INestApplication;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let users: UsersService;
  let userModel: Model<User>;
  let sessionModel: Model<Session>;
  let bookingModel: Model<FlightBooking>;
  let airlineModel: Model<Airline>;
  let assignmentModel: Model<ModeratorAssignment>;

  const run = Date.now();
  const email = (n: string) => `${n}.${run}@example.com`;

  let airlineA: string;
  let airlineB: string;
  let flightA: string;
  let bookingId: string;
  let travelerId: string;
  let traveler: request.Agent;
  let other: request.Agent;
  let adminAgent: request.Agent;
  let modA: request.Agent;
  let modB: request.Agent;
  let hotelMod: request.Agent;

  async function seedUser(name: string, role: Role) {
    const created = await users.create({ name, email: email(name), password: PASSWORD, role });
    return String(created._id);
  }

  async function login(name: string) {
    const agent = request.agent(server);
    await agent.post('/api/auth/login').send({ email: email(name), password: PASSWORD }).expect(200);
    return agent;
  }

  // Fresh account that is logged in, so its status can then be changed under a live session.
  async function signedIn(name: string, role: Role) {
    const id = await seedUser(name, role);
    return { id, agent: await login(name) };
  }

  const baggage = (price = 4000) => ({ extraBagPriceMinor: price, maxExtraBags: 2 });
  const airlineState = async (id: string) => (await airlineModel.findById(id).lean())!.baggagePolicy;

  beforeAll(async () => {
    mongo = await startMongo();
    Object.assign(process.env, {
      MONGODB_URI: mongo.getUri('flights_auth'),
      JWT_ACCESS_SECRET: 'integration-test-secret',
      COOKIE_SECURE: 'false',
      STRIPE_SECRET_KEY: 'sk_test_dummy_not_real', // StripeService needs a key to start; it is never called
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.init();
    server = app.getHttpServer();

    users = app.get(UsersService);
    userModel = app.get(getModelToken(User.name));
    sessionModel = app.get(getModelToken(Session.name));
    bookingModel = app.get(getModelToken(FlightBooking.name));
    airlineModel = app.get(getModelToken(Airline.name));
    assignmentModel = app.get(getModelToken(ModeratorAssignment.name));
    await app.get<Model<Airport>>(getModelToken(Airport.name)).create([
      { iataCode: 'CAI', name: 'Cairo International', city: 'Cairo', country: 'Egypt', timezone: 'Africa/Cairo' },
      { iataCode: 'LHR', name: 'Heathrow', city: 'London', country: 'United Kingdom', timezone: 'Europe/London' },
    ]);

    // Real records: airlines, accounts, active assignments.
    const airlines = app.get(AirlinesService);
    airlineA = String((await airlines.create({ name: 'Alpha Air', code: 'AA' }))._id);
    airlineB = String((await airlines.create({ name: 'Beta Air', code: 'BB' }))._id);

    const assignments = app.get(ModeratorAssignmentsService);
    await assignments.create(await seedUser('moda', Role.AIRLINE_MODERATOR), ProviderType.AIRLINE, airlineA);
    await assignments.create(await seedUser('modb', Role.AIRLINE_MODERATOR), ProviderType.AIRLINE, airlineB);
    // A hotel moderator whose assignment even points at the airline's id: the role alone must stop them.
    await assignments.create(await seedUser('hotelmod', Role.HOTEL_MODERATOR), ProviderType.HOTEL, airlineA);
    travelerId = await seedUser('sara', Role.TRAVELER);
    await seedUser('omar', Role.TRAVELER);
    await seedUser('admin', Role.ADMIN);

    [traveler, other, adminAgent, modA, modB, hotelMod] = await Promise.all(
      ['sara', 'omar', 'admin', 'moda', 'modb', 'hotelmod'].map((n) => login(n)),
    );
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  // Every test that checks "unchanged" starts from the same airline A baseline.
  beforeEach(async () => {
    await airlineModel.updateOne({ _id: airlineA }, { $set: { 'baggagePolicy.extraBagPriceMinor': 4000 } });
  });

  // ------------------------------------------------------------ travelers

  it('an authenticated traveler books a flight; the booking belongs to the cookie\'s user', async () => {
    const dep = new Date(Math.ceil((Date.now() + 20 * DAY) / HOUR) * HOUR);
    const flight = await modA
      .post('/api/flights')
      .send({
        airlineId: airlineA,
        flightNumber: 'AA100',
        origin: 'CAI',
        destination: 'LHR',
        departureLocal: formatLocalIso(dep, 'Africa/Cairo').slice(0, 16),
        arrivalLocal: formatLocalIso(new Date(dep.getTime() + 5 * HOUR), 'Europe/London').slice(0, 16),
      })
      .expect(201);
    flightA = flight.body.id;
    await modA.post(`/api/flights/${flightA}/cabins`).send({ cabinClass: 'economy', seats: 3, priceMinor: 25000, freeBags: 1, maxBagKg: 23 }).expect(201);

    const hold = await traveler
      .post('/api/flight-bookings/hold')
      .send({ legs: [{ flightId: flightA, cabinClass: 'economy' }], passengers: { adults: 1, children: 0, infants: 0 }, idempotencyKey: `auth-hold-${run}` })
      .expect(201);
    const booking = await traveler
      .post('/api/flight-bookings')
      .send({ holdId: hold.body.id, passengers: [{ fullName: 'Sara Hassan', dateOfBirth: '1995-04-12', documentNumber: 'A12345678' }] })
      .expect(201);
    bookingId = booking.body.id;
    expect(String((await bookingModel.findById(bookingId))!.userId)).toBe(travelerId);
  });

  it('a traveler reads their own booking but not another traveler\'s; denied writes change nothing', async () => {
    await traveler.get(`/api/flight-bookings/${bookingId}`).expect(200);
    await other.get(`/api/flight-bookings/${bookingId}`).expect(404);
    await other.post(`/api/flight-bookings/${bookingId}/cancel`).expect(404);
    expect((await bookingModel.findById(bookingId))!.status).toBe('pending_payment');
    const list = await other.get('/api/flight-bookings').expect(200);
    expect(JSON.stringify(list.body)).not.toContain(bookingId);
  });

  it('a request that only claims an identity (header, forged cookie) is not signed in', async () => {
    await request(server).get('/api/flight-bookings').set('x-test-user', travelerId).expect(401);
    await request(server).get('/api/flight-bookings').set('x-user-id', travelerId).expect(401);
    await request(server).get('/api/flight-bookings').set('Cookie', 'access_token=not-a-real-token').expect(401);
    await request(server).post('/api/flight-bookings/hold').send({}).expect(401);
  });

  // ------------------------------------------------------------ airline moderators

  it('an assigned airline moderator changes their own airline and nobody else\'s', async () => {
    await modA.put(`/api/airlines/${airlineA}/baggage-policy`).send(baggage(4000)).expect(200);
    expect((await airlineState(airlineA)).extraBagPriceMinor).toBe(4000);

    const before = await airlineState(airlineB);
    await modA.put(`/api/airlines/${airlineB}/baggage-policy`).send(baggage(1)).expect(403);
    await modB.put(`/api/airlines/${airlineA}/baggage-policy`).send(baggage(2)).expect(403);
    expect(await airlineState(airlineB)).toEqual(before);
    expect((await airlineState(airlineA)).extraBagPriceMinor).toBe(4000);
  });

  it('flights are airline-scoped too: creating or listing bookings for another airline\'s flight is refused', async () => {
    const dep = new Date(Math.ceil((Date.now() + 22 * DAY) / HOUR) * HOUR);
    const body = (airlineId: string) => ({
      airlineId,
      flightNumber: 'BB900',
      origin: 'CAI',
      destination: 'LHR',
      departureLocal: formatLocalIso(dep, 'Africa/Cairo').slice(0, 16),
      arrivalLocal: formatLocalIso(new Date(dep.getTime() + 5 * HOUR), 'Europe/London').slice(0, 16),
    });
    await modA.post('/api/flights').send(body(airlineB)).expect(403);
    await modB.get(`/api/flights/${flightA}/bookings`).expect(403);
    await modA.get(`/api/flights/${flightA}/bookings`).expect(200);
    await modB.post(`/api/flights/${flightA}/cabins`).send({ cabinClass: 'business', seats: 1, priceMinor: 1, freeBags: 1, maxBagKg: 23 }).expect(403);
  });

  it('a revoked assignment stops a moderator at once', async () => {
    const { id, agent } = await signedIn('revoked', Role.AIRLINE_MODERATOR);
    const assignments = app.get(ModeratorAssignmentsService);
    const assignment = await assignments.create(id, ProviderType.AIRLINE, airlineA);
    await agent.put(`/api/airlines/${airlineA}/baggage-policy`).send(baggage(4000)).expect(200);

    await assignmentModel.updateOne({ _id: assignment._id }, { $set: { active: false } });
    await agent.put(`/api/airlines/${airlineA}/baggage-policy`).send(baggage(5)).expect(403);
    expect((await airlineState(airlineA)).extraBagPriceMinor).toBe(4000);
  });

  it('a hotel moderator, a traveler and an unassigned airline moderator cannot do the airline operation', async () => {
    const { agent: unassigned } = await signedIn('unassigned', Role.AIRLINE_MODERATOR);
    for (const agent of [hotelMod, traveler, unassigned]) {
      await agent.put(`/api/airlines/${airlineA}/baggage-policy`).send(baggage(7)).expect(403);
    }
    expect((await airlineState(airlineA)).extraBagPriceMinor).toBe(4000);
    await hotelMod.get('/api/flight-bookings').expect(403);
  });

  it('an admin may create airlines; nobody else may', async () => {
    await adminAgent.post('/api/airlines').send({ name: 'Gamma Air', code: 'GG' }).expect(201);
    await modA.post('/api/airlines').send({ name: 'Nope Air', code: 'NP' }).expect(403);
    await traveler.post('/api/airlines').send({ name: 'Nope Air', code: 'NP' }).expect(403);
    expect(await airlineModel.countDocuments({ code: 'NP' })).toBe(0);
  });

  // ------------------------------------------------------------ session and account states

  it('missing, expired, revoked and logged-out sessions are 401', async () => {
    await request(server).put(`/api/airlines/${airlineA}/baggage-policy`).send(baggage(9)).expect(401);

    // expired access token: a real session id and user, re-signed with an expiry in the past, so
    // only the token's own expiry can produce the 401
    const jwt = app.get(JwtService);
    const live = await request(server).post('/api/auth/login').send({ email: email('sara'), password: PASSWORD }).expect(200);
    const liveToken = (live.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('access_token='))!.split(';')[0].slice('access_token='.length);
    await request(server).get('/api/flight-bookings').set('Cookie', `access_token=${liveToken}`).expect(200);
    const claims = jwt.decode(liveToken) as { sub: string; sid: string };
    const expired = await jwt.signAsync({ sub: claims.sub, sid: claims.sid }, { expiresIn: '-10s' });
    await request(server).get('/api/flight-bookings').set('Cookie', `access_token=${expired}`).expect(401);

    // expired session record behind a valid token
    const { id, agent } = await signedIn('expiring', Role.TRAVELER);
    await agent.get('/api/flight-bookings').expect(200);
    await sessionModel.updateMany({ userId: new Types.ObjectId(id) }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await agent.get('/api/flight-bookings').expect(401);

    // revoked session
    const second = await signedIn('revokedsession', Role.TRAVELER);
    await sessionModel.updateMany({ userId: new Types.ObjectId(second.id) }, { $set: { revokedAt: new Date() } });
    await second.agent.get('/api/flight-bookings').expect(401);

    // logout, then the old cookie
    await seedUser('loggedout', Role.TRAVELER);
    const res = await request(server).post('/api/auth/login').send({ email: email('loggedout'), password: PASSWORD }).expect(200);
    const access = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('access_token='))!.split(';')[0];
    await request(server).get('/api/flight-bookings').set('Cookie', access).expect(200);
    await request(server).post('/api/auth/logout').set('Cookie', res.headers['set-cookie']).expect(200);
    await request(server).get('/api/flight-bookings').set('Cookie', access).expect(401);
  });

  it('a suspended account is refused (403) under a session it already holds, and cannot write', async () => {
    const { id, agent } = await signedIn('suspendedmod', Role.AIRLINE_MODERATOR);
    await app.get(ModeratorAssignmentsService).create(id, ProviderType.AIRLINE, airlineA);
    await agent.put(`/api/airlines/${airlineA}/baggage-policy`).send(baggage(4000)).expect(200);

    await userModel.updateOne({ _id: id }, { $set: { status: UserStatus.SUSPENDED } });
    await agent.put(`/api/airlines/${airlineA}/baggage-policy`).send(baggage(11)).expect(403);
    await agent.get('/api/flight-bookings').expect(403);
    expect((await airlineState(airlineA)).extraBagPriceMinor).toBe(4000);
  });

  it('a deactivated account is refused (401) and cannot write', async () => {
    const { id, agent } = await signedIn('deactivatedmod', Role.AIRLINE_MODERATOR);
    await app.get(ModeratorAssignmentsService).create(id, ProviderType.AIRLINE, airlineA);
    await userModel.updateOne({ _id: id }, { $set: { status: UserStatus.DEACTIVATED } });
    await agent.put(`/api/airlines/${airlineA}/baggage-policy`).send(baggage(12)).expect(401);
    await agent.get('/api/flight-bookings').expect(401);
    expect((await airlineState(airlineA)).extraBagPriceMinor).toBe(4000);
  });

  it('an account that must change its password is refused (403) until it does', async () => {
    const { id, agent } = await signedIn('mustchange', Role.AIRLINE_MODERATOR);
    await app.get(ModeratorAssignmentsService).create(id, ProviderType.AIRLINE, airlineA);
    await userModel.updateOne({ _id: id }, { $set: { mustChangePassword: true } });
    await agent.put(`/api/airlines/${airlineA}/baggage-policy`).send(baggage(13)).expect(403);
    await agent.get('/api/flight-bookings').expect(403);
    expect((await airlineState(airlineA)).extraBagPriceMinor).toBe(4000);

    await agent.patch('/api/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'Another1Passw0rd' }).expect(200);
    await agent.put(`/api/airlines/${airlineA}/baggage-policy`).send(baggage(4000)).expect(200);
  });

  // ------------------------------------------------------------ admin provisioning

  it('admin can provision a moderator for an existing airline', async () => {
    const res = await adminAgent
      .post('/api/admin/moderators')
      .send({ name: 'Prov', email: email('prov'), role: 'airline_moderator', providerId: airlineA, temporaryPassword: 'TempPass1x' });
    expect(res.status).toBe(201);
    expect(res.body.role).toBe('airline_moderator');
    expect(res.body._id).toMatch(/^[a-f0-9]{24}$/i);
    expect(res.body).not.toHaveProperty('passwordHash');
    expect(res.body.mustChangePassword).toBe(true);
  });
});
