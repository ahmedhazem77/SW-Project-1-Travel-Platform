import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { IdentityService } from './identity.service';
import { Session, SessionSchema } from './schemas/session.schema';
import { SessionsService } from './sessions.service';
import { PaymentsController } from '../payments/payments.controller';
import { PaymentsService } from '../payments/payments.service';
import { MailService } from '../notifications/mail.service';
import { AccountIntegrationsService } from '../users/account-integrations.service';
import { User, UserSchema } from '../users/user.schema';
import { UsersService } from '../users/users.service';
import { VerifiedUserGuard } from './guards/verified-user.guard';

const PASSWORD = 'Passw0rd1';

// ACC-07 over HTTP: real controllers, guards, sessions and MongoDB (in memory).
describe('password reset over HTTP (ACC-07)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let usersService: UsersService;
  const moduleRefUsers = () => usersService;
  let userModel: import('mongoose').Model<User>;
  const sent: string[] = [];
  const payments = { create: async () => ({ ok: true }) };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(mongod.getUri(), { dbName: 'acc07-http' }),
        MongooseModule.forFeature([
          { name: User.name, schema: UserSchema },
          { name: Session.name, schema: SessionSchema },
        ]),
        JwtModule.register({ secret: 'acc07-http-secret' }),
      ],
      controllers: [AuthController, PaymentsController],
      providers: [
        AuthService,
        UsersService,
        SessionsService,
        JwtAuthGuard,
        VerifiedUserGuard,
        Reflector,
        { provide: AccountIntegrationsService, useValue: {} },
        {
          provide: IdentityService,
          useValue: {
            buildAuthUser: async (
              user: { id: string; emailVerified: boolean },
              sid: string,
            ) => ({
              userId: user.id,
              sessionId: sid,
              emailVerified: user.emailVerified,
            }),
          },
        },
        { provide: PaymentsService, useValue: payments },
        {
          provide: MailService,
          useValue: {
            send: async (_to: string, _s: string, body: string) =>
              void sent.push(body),
          },
        },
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
    userModel = moduleRef.get(`${User.name}Model`);
    usersService = moduleRef.get(UsersService);
  });
  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  const api = () => request(app.getHttpServer());
  const EMAIL = 'rita@example.com';
  const post = (email: string) =>
    api().post('/api/auth/forgot-password').send({ email });
  // Ages any pending token past the 60 s cooldown, keeping it valid.
  const reqReset = async (email = EMAIL) => {
    await userModel.updateMany(
      { email, passwordResetExpiresAt: { $exists: true } },
      [
        {
          $set: {
            passwordResetExpiresAt: {
              $subtract: ['$passwordResetExpiresAt', 2 * 60 * 1000],
            },
          },
        },
      ],
      { updatePipeline: true },
    );
    const res = await post(email);
    expect(res.status).toBe(200);
    return res;
  };
  const tokenOf = (i: number) =>
    /valid for 30 minutes\): ([a-f0-9]+)/.exec(sent[i])![1];

  beforeAll(async () => {
    await api()
      .post('/api/auth/register')
      .send({
        name: 'Rita',
        email: EMAIL,
        password: PASSWORD,
        acceptTerms: true,
      })
      .expect(201);
    sent.length = 0; // drop the verification mail
  });

  it('known and unknown email give identical responses; mail only for known', async () => {
    const known = await reqReset();
    const unknown = await reqReset('nobody@example.com');
    expect(unknown.body).toEqual(known.body);
    expect(sent).toHaveLength(1);
    const user = await userModel
      .findOne({ email: EMAIL })
      .select('+passwordResetTokenHash');
    expect(user!.passwordResetTokenHash).toHaveLength(64);
    expect(user!.passwordResetTokenHash).not.toBe(tokenOf(0));
    expect(JSON.stringify(user!.toJSON())).not.toContain('passwordReset');
    sent.length = 0;
  });

  it('valid reset works, old password stops, sessions revoked, token single use', async () => {
    await reqReset();
    const token = tokenOf(0);
    sent.length = 0;
    const login = await api()
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD })
      .expect(200);
    const cookies = login.headers['set-cookie'] as unknown as string[];
    await api().get('/api/auth/me').set('Cookie', cookies).expect(200);

    await api()
      .post('/api/auth/reset-password')
      .send({ token, password: 'weak' })
      .expect(400);
    await api()
      .post('/api/auth/reset-password')
      .send({ token, password: 'Newpassw0rd' })
      .expect(200);

    await api().get('/api/auth/me').set('Cookie', cookies).expect(401);
    await api()
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD })
      .expect(401);
    await api()
      .post('/api/auth/login')
      .send({ email: EMAIL, password: 'Newpassw0rd' })
      .expect(200);
    await api()
      .post('/api/auth/reset-password')
      .send({ token, password: 'Another1pass' })
      .expect(400);
    const user = await userModel
      .findOne({ email: EMAIL })
      .select('+passwordResetTokenHash');
    expect(user!.passwordResetTokenHash).toBeUndefined();
    expect(user!.emailVerified).toBe(true);
  });

  it('expired token (31 minutes) is rejected', async () => {
    await reqReset();
    const token = tokenOf(0);
    sent.length = 0;
    await userModel.updateOne(
      { email: EMAIL },
      { passwordResetExpiresAt: new Date(Date.now() - 60 * 1000) },
    );
    await api()
      .post('/api/auth/reset-password')
      .send({ token, password: 'Expired1pass' })
      .expect(400);
  });

  it('token expiry is 30 minutes from request', async () => {
    await reqReset();
    sent.length = 0;
    const user = await userModel
      .findOne({ email: EMAIL })
      .select('+passwordResetExpiresAt');
    const ms = user!.passwordResetExpiresAt!.getTime() - Date.now();
    expect(ms).toBeGreaterThan(29 * 60 * 1000);
    expect(ms).toBeLessThanOrEqual(30 * 60 * 1000);
  });

  it('older token is invalid after a newer request', async () => {
    await reqReset();
    await reqReset();
    const [older, newer] = [tokenOf(0), tokenOf(1)];
    sent.length = 0;
    await api()
      .post('/api/auth/reset-password')
      .send({ token: older, password: 'Older1pass' })
      .expect(400);
    await api()
      .post('/api/auth/reset-password')
      .send({ token: newer, password: 'Newer1pass' })
      .expect(200);
  });

  it('rejects malformed input', async () => {
    await api()
      .post('/api/auth/forgot-password')
      .send({ email: 'nope' })
      .expect(400);
    await api()
      .post('/api/auth/reset-password')
      .send({ password: 'Valid1pass' })
      .expect(400);
  });

  it('cooldown: a second request within 60 s sends nothing and keeps the first token', async () => {
    const first = await reqReset();
    const second = await post(EMAIL).expect(200);
    expect(second.body).toEqual(first.body);
    expect(sent).toHaveLength(1);
    const token = tokenOf(0);
    sent.length = 0;
    await api()
      .post('/api/auth/reset-password')
      .send({ token, password: 'Cooldown1pass' })
      .expect(200);
  });

  it('change-password and admin temporary password clear a pending reset token', async () => {
    const users = moduleRefUsers();
    await reqReset();
    const token = tokenOf(0);
    sent.length = 0;
    const doc = await userModel.findOne({ email: EMAIL });
    await users.setTemporaryPassword(doc!.id, 'Temp0rary1pw');
    await api()
      .post('/api/auth/reset-password')
      .send({ token, password: 'AfterTemp1pw' })
      .expect(400);

    await reqReset();
    const token2 = tokenOf(0);
    sent.length = 0;
    await users.changePassword(doc!.id, 'Temp0rary1pw', 'Changed1pass');
    await api()
      .post('/api/auth/reset-password')
      .send({ token: token2, password: 'AfterChange1' })
      .expect(400);
  });

  it('rejects over-long email', async () => {
    await post(`${'a'.repeat(250)}@example.com`).expect(400);
  });
});
