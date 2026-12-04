import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Model, Types } from 'mongoose';
import request from 'supertest';

import { AuthModule } from '../auth/auth.module';
import { ACCESS_COOKIE } from '../auth/cookie.util';
import { HotelRecord } from '../hotels/schemas/hotel.schema';
import { Itinerary, ItineraryVisibility } from '../itineraries/schemas/itinerary.schema';
import { User, UserDocument } from '../users/user.schema';
import { UsersService } from '../users/users.service';
import { FavoritesModule } from './favorites.module';

const PASSWORD = 'TravelTest123';

describe('Favorites HTTP wiring', () => {
  let mongo: MongoMemoryServer;
  let moduleRef: TestingModule;
  let app: INestApplication;
  let hotelModel: Model<HotelRecord>;
  let itineraryModel: Model<Itinerary>;
  let userModel: Model<UserDocument>;
  let cookie: string;
  let otherCookie: string;
  let hotelId: string;
  let publicItinId: string;
  let privateItinId: string;
  const previousSecret = process.env.JWT_ACCESS_SECRET;

  async function login(email: string) {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const raw = res.headers['set-cookie'];
    const cookies = Array.isArray(raw) ? raw : [raw];
    const c = cookies.find(
      (x): x is string => typeof x === 'string' && x.startsWith(`${ACCESS_COOKIE}=`),
    );
    if (!c) throw new Error('no access cookie');
    return c.split(';', 1)[0]!;
  }

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'favorites-integration-test-secret';
    mongo = await MongoMemoryServer.create();
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongo.getUri()),
        AuthModule,
        FavoritesModule,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    await app.init();

    hotelModel = moduleRef.get(getModelToken('Hotel'));
    itineraryModel = moduleRef.get(getModelToken(Itinerary.name));
    userModel = moduleRef.get(getModelToken(User.name));
    const users = moduleRef.get(UsersService);
    await users.create({ name: 'Fav One', email: 'fav1@example.test', password: PASSWORD });
    await users.create({ name: 'Fav Two', email: 'fav2@example.test', password: PASSWORD });
    cookie = await login('fav1@example.test');
    otherCookie = await login('fav2@example.test');

    const owner = (await userModel.findOne({ email: 'fav2@example.test' }))!;
    hotelId = String(
      (
        await hotelModel.create({
          name: 'H',
          cityId: new Types.ObjectId(),
          countryId: new Types.ObjectId(),
          timeZone: 'UTC',
          currency: 'USD',
        })
      )._id,
    );
    const base = { startDate: new Date('2026-12-10'), ownerId: owner._id, countryIds: [new Types.ObjectId()], days: [], transportCosts: [] };
    publicItinId = String(
      (await itineraryModel.create({ ...base, title: 'Pub', visibility: ItineraryVisibility.PUBLIC }))._id,
    );
    privateItinId = String(
      (await itineraryModel.create({ ...base, title: 'Priv', visibility: ItineraryVisibility.PRIVATE }))._id,
    );
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
    if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = previousSecret;
  });

  it('rejects unauthenticated POST, GET and DELETE with 401', async () => {
    const http = request(app.getHttpServer());
    await http.post('/api/favorites').send({ type: 'hotel', targetId: hotelId }).expect(401);
    await http.get('/api/favorites').expect(401);
    await http.delete(`/api/favorites/${new Types.ObjectId()}`).expect(401);
  });

  it('saves, lists, dedupes and removes for the signed-in user', async () => {
    const http = request(app.getHttpServer());
    const a = await http
      .post('/api/favorites').set('Cookie', cookie)
      .send({ type: 'hotel', targetId: hotelId }).expect(200);
    const b = await http
      .post('/api/favorites').set('Cookie', cookie)
      .send({ type: 'hotel', targetId: hotelId }).expect(200);
    expect(b.body.id).toBe(a.body.id);
    await http
      .post('/api/favorites').set('Cookie', cookie)
      .send({ type: 'itinerary', targetId: publicItinId }).expect(200);
    await http
      .post('/api/favorites').set('Cookie', cookie)
      .send({ type: 'itinerary', targetId: privateItinId }).expect(404);
    await http
      .post('/api/favorites').set('Cookie', cookie)
      .send({ type: 'bogus', targetId: hotelId }).expect(400);

    const all = await http.get('/api/favorites').set('Cookie', cookie).expect(200);
    expect(all.body).toMatchObject({ total: 2, page: 1, limit: 10 });
    expect(all.body.items).toHaveLength(2);
    await http.get('/api/favorites?page=0').set('Cookie', cookie).expect(400);
    const hotels = await http.get('/api/favorites?type=hotel').set('Cookie', cookie).expect(200);
    expect(hotels.body.items).toHaveLength(1);
    expect((await http.get('/api/favorites').set('Cookie', otherCookie).expect(200)).body.items).toEqual([]);

    await http.delete(`/api/favorites/${a.body.id}`).set('Cookie', otherCookie).expect(404);
    await http.delete(`/api/favorites/${a.body.id}`).set('Cookie', cookie).expect(204);
    expect((await http.get('/api/favorites').set('Cookie', cookie).expect(200)).body.items).toHaveLength(1);
  });

  it('hides a favourite whose hotel was deactivated', async () => {
    const http = request(app.getHttpServer());
    const f = await http
      .post('/api/favorites').set('Cookie', cookie)
      .send({ type: 'hotel', targetId: hotelId }).expect(200);
    await hotelModel.updateOne({ _id: hotelId }, { active: false });
    const list = await http.get('/api/favorites?type=hotel').set('Cookie', cookie).expect(200);
    expect(list.body.items).toEqual([]);
    await http.delete(`/api/favorites/${f.body.id}`).set('Cookie', cookie).expect(204);
  });
});
