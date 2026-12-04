import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { JwtService } from '@nestjs/jwt';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Model, Types } from 'mongoose';
import request from 'supertest';

import { AuthModule } from '../auth/auth.module';
import { ACCESS_COOKIE } from '../auth/cookie.util';
import { Session } from '../auth/schemas/session.schema';
import { Role } from '../enums/role.enum';
import { UserStatus } from '../enums/user-status.enum';
import { ItinerariesModule } from './itineraries.module';
import { Itinerary } from './schemas/itinerary.schema';
import {
  Country,
  CountryDocument,
} from '../reference/schemas/country.schema';
import { User, UserDocument } from '../users/user.schema';
import { UsersService } from '../users/users.service';

const JWT_ACCESS_SECRET = 'itineraries-auth-integration-test-secret';
const PASSWORD = 'TravelTest123';
const ITINERARY_ID = '65a000000000000000000001';
const DAY_ID = '65a000000000000000000002';
const ACTIVITY_ID = '65a000000000000000000003';
const IMAGE_ID = '65a000000000000000000006';
const BUDGET_ID = '65a000000000000000000004';
const TRANSPORT_ID = '65a000000000000000000005';

type HttpMethod = 'get' | 'post' | 'patch' | 'delete';

const privateRoutes: Array<[HttpMethod, string]> = [
  ['post', '/api/itineraries'],
  ['get', '/api/itineraries'],
  ['get', '/api/itineraries/my'],
  ['get', `/api/itineraries/${ITINERARY_ID}`],
  ['patch', `/api/itineraries/${ITINERARY_ID}`],
  ['delete', `/api/itineraries/${ITINERARY_ID}`],
  ['post', `/api/itineraries/${ITINERARY_ID}/clone`],
  ['post', `/api/itineraries/${ITINERARY_ID}/days`],
  ['patch', `/api/itineraries/${ITINERARY_ID}/days/reorder`],
  ['patch', `/api/itineraries/${ITINERARY_ID}/days/${DAY_ID}`],
  ['delete', `/api/itineraries/${ITINERARY_ID}/days/${DAY_ID}`],
  [
    'post',
    `/api/itineraries/${ITINERARY_ID}/days/${DAY_ID}/activities`,
  ],
  [
    'patch',
    `/api/itineraries/${ITINERARY_ID}/days/${DAY_ID}/activities/${ACTIVITY_ID}`,
  ],
  [
    'delete',
    `/api/itineraries/${ITINERARY_ID}/days/${DAY_ID}/activities/${ACTIVITY_ID}`,
  ],
  [
    'post',
    `/api/itineraries/${ITINERARY_ID}/days/${DAY_ID}/activities/${ACTIVITY_ID}/images`,
  ],
  [
    'delete',
    `/api/itineraries/${ITINERARY_ID}/days/${DAY_ID}/activities/${ACTIVITY_ID}/images/${IMAGE_ID}`,
  ],
  [
    'post',
    `/api/itineraries/${ITINERARY_ID}/days/${DAY_ID}/budgets`,
  ],
  [
    'patch',
    `/api/itineraries/${ITINERARY_ID}/days/${DAY_ID}/budgets/${BUDGET_ID}`,
  ],
  [
    'delete',
    `/api/itineraries/${ITINERARY_ID}/days/${DAY_ID}/budgets/${BUDGET_ID}`,
  ],
  ['post', `/api/itineraries/${ITINERARY_ID}/transport-costs`],
  [
    'patch',
    `/api/itineraries/${ITINERARY_ID}/transport-costs/${TRANSPORT_ID}`,
  ],
  [
    'delete',
    `/api/itineraries/${ITINERARY_ID}/transport-costs/${TRANSPORT_ID}`,
  ],
  ['get', `/api/itineraries/${ITINERARY_ID}/budget-summary`],
  ['get', `/api/itineraries/${ITINERARY_ID}/budget-summary/converted`],
  ['get', `/api/itineraries/${ITINERARY_ID}/hotels?guests=1`],
  ['get', `/api/itineraries/${ITINERARY_ID}/flights?origin=CAI`],
  ['post', `/api/itineraries/${ITINERARY_ID}/bookings`],
  ['get', `/api/itineraries/${ITINERARY_ID}/pdf`],
];

describe('Itineraries and Auth integration', () => {
  let mongoServer: MongoMemoryServer;
  let moduleRef: TestingModule;
  let app: INestApplication;
  let usersService: UsersService;
  let userModel: Model<UserDocument>;
  let sessionModel: Model<Session>;
  let countryModel: Model<Country>;
  let itineraryModel: Model<Itinerary>;
  let owner: UserDocument;
  let otherUser: UserDocument;
  let country: CountryDocument;
  let ownerCookie: string;
  let otherUserCookie: string;
  const previousSecret = process.env.JWT_ACCESS_SECRET;

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = JWT_ACCESS_SECRET;
    mongoServer = await MongoMemoryServer.create();

    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongoServer.getUri()),
        AuthModule,
        ItinerariesModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();

    usersService = moduleRef.get(UsersService);
    userModel = moduleRef.get<Model<UserDocument>>(getModelToken(User.name));
    sessionModel = moduleRef.get<Model<Session>>(
      getModelToken(Session.name),
    );
    countryModel = moduleRef.get<Model<Country>>(
      getModelToken(Country.name),
    );
    itineraryModel = moduleRef.get<Model<Itinerary>>(
      getModelToken(Itinerary.name),
    );

  }, 120_000);

  beforeEach(async () => {
    await Promise.all([
      userModel.deleteMany({}),
      sessionModel.deleteMany({}),
      countryModel.deleteMany({}),
      itineraryModel.deleteMany({}),
    ]);

    [owner, otherUser] = await Promise.all([
      usersService.create({
        name: 'Itinerary Owner',
        email: 'owner@example.test',
        password: PASSWORD,
      }),
      usersService.create({
        name: 'Other User',
        email: 'other@example.test',
        password: PASSWORD,
      }),
    ]);
    country = await countryModel.create({
      code: 'ZZ',
      name: 'Test Country',
      currency: 'USD',
    });
    [ownerCookie, otherUserCookie] = await Promise.all([
      login(owner.email),
      login(otherUser.email),
    ]);
  });

  afterAll(async () => {
    await app?.close();
    await mongoServer?.stop();
    if (previousSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = previousSecret;
    }
  });

  async function login(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const setCookie = response.headers['set-cookie'];
    const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
    const accessCookie = cookies.find(
      (cookie): cookie is string =>
        typeof cookie === 'string' &&
        cookie.startsWith(`${ACCESS_COOKIE}=`),
    );
    if (!accessCookie) {
      throw new Error('Auth login did not set the access cookie');
    }
    const cookieHeader = accessCookie.split(';', 1)[0];
    if (!cookieHeader) {
      throw new Error('Auth login returned an empty access cookie');
    }
    return cookieHeader;
  }

  async function createItinerary(
    cookie: string,
    title: string,
    visibility?: 'private' | 'public',
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/itineraries')
      .set('Cookie', cookie)
      .send({
        title,
        startDate: '2026-12-10',
        countryIds: [country._id.toString()],
        ...(visibility ? { visibility } : {}),
      })
      .expect(201);
    return String(response.body._id);
  }

  function call(method: HttpMethod, path: string) {
    const client = request(app.getHttpServer());
    switch (method) {
      case 'get':
        return client.get(path);
      case 'post':
        return client.post(path);
      case 'patch':
        return client.patch(path);
      case 'delete':
        return client.delete(path);
    }
  }

  it('rejects unauthenticated requests on every private itinerary route', async () => {
    for (const [method, path] of privateRoutes) {
      const response = await call(method, path);
      expect(response.status).toBe(401);
    }
  });

  it('rejects invalid and expired access cookies', async () => {
    await request(app.getHttpServer())
      .get('/api/itineraries')
      .set('Cookie', `${ACCESS_COOKIE}=not-a-jwt`)
      .expect(401);

    const expiredToken = await moduleRef.get(JwtService).signAsync(
      {
        sub: owner.id,
        sid: new Types.ObjectId().toString(),
        role: Role.TRAVELER,
      },
      { expiresIn: -1 },
    );
    await request(app.getHttpServer())
      .get('/api/itineraries')
      .set('Cookie', `${ACCESS_COOKIE}=${expiredToken}`)
      .expect(401);
  });

  it('lets an authenticated owner create, list, and read a private itinerary', async () => {
    const itineraryId = await createItinerary(ownerCookie, 'Owner private trip');
    const details = await request(app.getHttpServer())
      .get(`/api/itineraries/${itineraryId}`)
      .set('Cookie', ownerCookie)
      .expect(200);
    const mine = await request(app.getHttpServer())
      .get('/api/itineraries')
      .set('Cookie', ownerCookie)
      .expect(200);

    expect(details.body.title).toBe('Owner private trip');
    expect(details.body.visibility).toBe('private');
    expect(mine.body.data.map((item: { _id: string }) => item._id)).toContain(
      itineraryId,
    );
  });

  it('does not let another user read, modify, or delete a private itinerary', async () => {
    const itineraryId = await createItinerary(ownerCookie, 'Owner private trip');

    await request(app.getHttpServer())
      .get(`/api/itineraries/${itineraryId}`)
      .set('Cookie', otherUserCookie)
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/itineraries/${itineraryId}`)
      .set('Cookie', otherUserCookie)
      .send({ title: 'Unauthorized change' })
      .expect(403);
    await request(app.getHttpServer())
      .delete(`/api/itineraries/${itineraryId}`)
      .set('Cookie', otherUserCookie)
      .expect(403);

    const ownerView = await request(app.getHttpServer())
      .get(`/api/itineraries/${itineraryId}`)
      .set('Cookie', ownerCookie)
      .expect(200);
    expect(ownerView.body.title).toBe('Owner private trip');
  });

  it('allows public search and details without a cookie, hiding deactivated authors', async () => {
    const itineraryId = await createItinerary(
      ownerCookie,
      'Public test trip',
      'public',
    );

    const search = await request(app.getHttpServer())
      .get('/api/itineraries/public/search')
      .query({ search: 'Public test trip' })
      .expect(200);
    expect(search.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: 'Public test trip' }),
      ]),
    );

    const details = await request(app.getHttpServer())
      .get(`/api/itineraries/public/${itineraryId}`)
      .expect(200);
    expect(details.body.author.name).toBe('Itinerary Owner');

    await userModel.updateOne(
      { _id: owner.id },
      { status: UserStatus.DEACTIVATED },
    );
    const hiddenSearch = await request(app.getHttpServer())
      .get('/api/itineraries/public/search')
      .query({ search: 'Public test trip' })
      .expect(200);
    expect(hiddenSearch.body.data).toHaveLength(0);
    await request(app.getHttpServer())
      .get(`/api/itineraries/public/${itineraryId}`)
      .expect(404);
  });

  it('rejects suspended and deactivated accounts on private routes and login', async () => {
    await userModel.updateOne(
      { _id: owner.id },
      { status: UserStatus.SUSPENDED },
    );
    await request(app.getHttpServer())
      .get('/api/itineraries')
      .set('Cookie', ownerCookie)
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: owner.email, password: PASSWORD })
      .expect(403);

    await userModel.updateOne(
      { _id: otherUser.id },
      { status: UserStatus.DEACTIVATED },
    );
    await request(app.getHttpServer())
      .get('/api/itineraries')
      .set('Cookie', otherUserCookie)
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: otherUser.email, password: PASSWORD })
      .expect(401);
  });

  it('documents the registered cookie scheme on private operations only', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Itineraries Auth Integration')
        .addCookieAuth(ACCESS_COOKIE, undefined, ACCESS_COOKIE)
        .addBearerAuth()
        .build(),
    );
    const cookieScheme = document.components?.securitySchemes?.[ACCESS_COOKIE];
    expect(cookieScheme).toMatchObject({
      type: 'apiKey',
      in: 'cookie',
      name: ACCESS_COOKIE,
    });

    const schemes = Object.keys(document.components?.securitySchemes ?? {});
    for (const [path, pathItem] of Object.entries(document.paths)) {
      for (const operation of Object.values(pathItem ?? {})) {
        for (const requirement of (operation as { security?: Record<string, string[]>[] })?.security ?? []) {
          for (const name of Object.keys(requirement)) {
            expect({ path, name, registered: schemes.includes(name) }).toMatchObject({ registered: true });
          }
        }
      }
    }

    let protectedOperations = 0;
    let publicOperations = 0;
    for (const [path, pathItem] of Object.entries(document.paths)) {
      const operations = [
        ['get', pathItem?.get],
        ['post', pathItem?.post],
        ['patch', pathItem?.patch],
        ['delete', pathItem?.delete],
      ] as const;
      for (const [method, operation] of operations) {
        if (
          !operation?.tags?.some((tag) =>
            tag.toLowerCase().startsWith('itinerar'),
          )
        ) {
          continue;
        }
        const security = operation.security ?? [];
        if (method === 'get' && path.includes('/public')) {
          publicOperations += 1;
          expect(security).not.toContainEqual({ [ACCESS_COOKIE]: [] });
        } else {
          protectedOperations += 1;
          expect(security).toContainEqual({ [ACCESS_COOKIE]: [] });
        }
      }
    }
    expect(protectedOperations).toBeGreaterThan(0);
    expect(publicOperations).toBeGreaterThanOrEqual(2);
  });
  describe('booking links and PDF (ITN-27, ITN-28)', () => {
    const binaryParser = (
      res: request.Response,
      cb: (err: Error | null, body: Buffer) => void,
    ) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    };

    it('serves the PDF to the owner with the right content type', async () => {
      const id = await createItinerary(ownerCookie, 'PDF trip');
      const res = await request(app.getHttpServer())
        .get(`/api/itineraries/${id}/pdf`)
        .set('Cookie', ownerCookie)
        .buffer(true)
        .parse(binaryParser)
        .expect(200);
      expect(res.headers['content-type']).toContain('application/pdf');
      expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    });

    it('refuses the PDF to a non-owner and to anonymous callers', async () => {
      const id = await createItinerary(ownerCookie, 'PDF trip');
      await request(app.getHttpServer())
        .get(`/api/itineraries/${id}/pdf`)
        .set('Cookie', otherUserCookie)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/api/itineraries/${id}/pdf`)
        .expect(401);
    });

    it('only lets the itinerary owner link bookings, and hides unknown bookings', async () => {
      const id = await createItinerary(ownerCookie, 'Link trip');
      const body = {
        type: 'flight',
        bookingId: new Types.ObjectId().toString(),
        dayId: new Types.ObjectId().toString(),
      };
      await request(app.getHttpServer())
        .post(`/api/itineraries/${id}/bookings`)
        .set('Cookie', otherUserCookie)
        .send(body)
        .expect(403);
      await request(app.getHttpServer())
        .post(`/api/itineraries/${id}/bookings`)
        .send(body)
        .expect(401);
      // owner, but the day does not exist
      await request(app.getHttpServer())
        .post(`/api/itineraries/${id}/bookings`)
        .set('Cookie', ownerCookie)
        .send(body)
        .expect(404);
    });
  });
});
