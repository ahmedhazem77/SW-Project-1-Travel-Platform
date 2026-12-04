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

// ACC-02 over HTTP: real controllers, guards, sessions and MongoDB (in memory).
describe('email verification over HTTP (ACC-02)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let userModel: import('mongoose').Model<User>;
  const sent: string[] = [];
  const payments = { create: async () => ({ ok: true }) };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(mongod.getUri(), { dbName: 'acc02-http' }),
        MongooseModule.forFeature([
          { name: User.name, schema: UserSchema },
          { name: Session.name, schema: SessionSchema },
        ]),
        JwtModule.register({ secret: 'acc02-http-secret' }),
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
  });
  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  const register = () =>
    request(app.getHttpServer()).post('/api/auth/register').send({
      name: 'Ana',
      email: 'ana@example.com',
      password: PASSWORD,
      acceptTerms: true,
    });

  it('register hides token hash and expiry; unverified user logs in but gets 403 on payments until verified', async () => {
    const res = await register().expect(201);
    expect(res.body).not.toHaveProperty('emailVerificationTokenHash');
    expect(res.body).not.toHaveProperty('emailVerificationExpiresAt');
    expect(res.body.emailVerified).toBe(false);

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'ana@example.com', password: PASSWORD })
      .expect(200);
    const cookies = login.headers['set-cookie'] as unknown as string[];

    const denied = await request(app.getHttpServer())
      .post('/api/payments')
      .set('Cookie', cookies)
      .send({})
      .expect(403);
    expect(denied.body.message).toBe('Email not verified');

    const token = /token=([a-f0-9]+)/.exec(sent[0])![1];
    await request(app.getHttpServer())
      .get(`/api/auth/verify-email?token=${token}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/auth/verify-email?token=${token}`)
      .expect(400);

    // A new session now reflects the verified account.
    const relogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'ana@example.com', password: PASSWORD });
    await request(app.getHttpServer())
      .post('/api/payments')
      .set('Cookie', relogin.headers['set-cookie'] as unknown as string[])
      .send({})
      // Past the guards: the empty body now fails DTO validation instead of 403.
      .expect(400);
    expect(await userModel.countDocuments({ emailVerified: true })).toBe(1);
  });
});
