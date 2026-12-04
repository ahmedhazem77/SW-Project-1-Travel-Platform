import { jest } from '@jest/globals';
import {
  ForbiddenException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { model, Types } from 'mongoose';
import { plainToInstance } from 'class-transformer';
import { Role } from '../enums/role.enum';
import { UserStatus } from '../enums/user-status.enum';
import { UsersService } from '../users/users.service';
import { User, UserSchema } from '../users/user.schema';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { IdentityService } from './identity.service';
import { MailService } from '../notifications/mail.service';
import { SessionsService } from './sessions.service';
import { Session } from './schemas/session.schema';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './cookie.util';
import type { Request, Response } from 'express';

const PASSWORD = 'Passw0rd1';
const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const TestUser = model<User>('AuthServiceSpecUser', UserSchema);
const userId = new Types.ObjectId();
const sessionId = new Types.ObjectId();
const makeUser = (over: Partial<User> = {}) =>
  new TestUser({
    _id: userId,
    name: 'Ana',
    email: 'ana@example.com',
    role: Role.TRAVELER,
    status: UserStatus.ACTIVE,
    passwordHash: 'unused',
    ...over,
  });
const makeSession = (over: Record<string, unknown> = {}) => ({
  id: sessionId.toString(),
  _id: sessionId,
  userId,
  tokenHash: sha256('old-token'),
  revokedAt: null,
  expiresAt: new Date(Date.now() + 3600000),
  lastActivityAt: new Date(),
  save: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
  ...over,
});
const query = <T>(value: T) => ({ exec: async () => value });
type SessionData = ReturnType<typeof makeSession>;
type Fields = Record<string, unknown>;

// Use real AuthService, SessionsService and JwtAuthGuard; mock persistence only
// at the session model boundary, and mock the user/identity collaborators.
describe('Authentication and session contracts', () => {
  let moduleRef: TestingModule;
  let service: AuthService;
  let guard: JwtAuthGuard;
  let controller: AuthController;
  let jwt: JwtService;
  const users = {
    create: jest.fn<UsersService['create']>(),
    verifyEmail: jest.fn<UsersService['verifyEmail']>(),
    findByEmail: jest.fn<UsersService['findByEmail']>(),
    findById: jest.fn<UsersService['findById']>(),
    isLocked: jest.fn<UsersService['isLocked']>(),
    registerFailedLogin: jest.fn<UsersService['registerFailedLogin']>(),
    resetLoginAttempts: jest.fn<UsersService['resetLoginAttempts']>(),
  };
  const sessions = {
    create: jest.fn<(fields: Fields) => Promise<SessionData>>(),
    findById:
      jest.fn<(id: string) => ReturnType<typeof query<SessionData | null>>>(),
    findOne:
      jest.fn<
        (filter: Fields) => ReturnType<typeof query<SessionData | null>>
      >(),
    findOneAndUpdate:
      jest.fn<
        (
          filter: Fields,
          update: Fields,
          options?: Fields,
        ) => ReturnType<typeof query<SessionData | null>>
      >(),
    updateOne:
      jest.fn<
        (
          filter: Fields,
          update: Fields,
        ) => ReturnType<typeof query<{ modifiedCount: number }>>
      >(),
    updateMany:
      jest.fn<
        (
          filter: Fields,
          update: Fields,
        ) => ReturnType<typeof query<{ modifiedCount: number }>>
      >(),
  };
  const mail = { send: jest.fn<MailService['send']>() };
  const identity = {
    buildAuthUser: jest.fn<IdentityService['buildAuthUser']>(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    jwt = new JwtService({ secret: 'auth-spec-test-secret' });
    users.isLocked.mockReturnValue(false);
    users.registerFailedLogin.mockResolvedValue(undefined);
    users.resetLoginAttempts.mockResolvedValue(undefined);
    sessions.create.mockImplementation(async (fields) => makeSession(fields));
    sessions.findById.mockReturnValue(query(null));
    sessions.findOne.mockReturnValue(query(null));
    sessions.findOneAndUpdate.mockReturnValue(query(null));
    sessions.updateOne.mockReturnValue(query({ modifiedCount: 1 }));
    sessions.updateMany.mockReturnValue(query({ modifiedCount: 1 }));
    identity.buildAuthUser.mockImplementation(async (user, sid) => ({
      userId: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      sessionId: sid,
      mustChangePassword: user.mustChangePassword,
      emailVerified: user.emailVerified,
    }));
    moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        AuthService,
        SessionsService,
        JwtAuthGuard,
        { provide: UsersService, useValue: users },
        { provide: MailService, useValue: mail },
        { provide: JwtService, useValue: jwt },
        { provide: IdentityService, useValue: identity },
        { provide: Reflector, useValue: { getAllAndOverride: () => false } },
        { provide: getModelToken(Session.name), useValue: sessions },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
    guard = moduleRef.get(JwtAuthGuard);
    controller = moduleRef.get(AuthController);
  });

  afterEach(async () => {
    await moduleRef?.close();
  });

  const credentials = (password = PASSWORD) => ({
    email: 'ana@example.com',
    password,
  });
  const validUser = async (over: Partial<User> = {}) =>
    makeUser({ passwordHash: await bcrypt.hash(PASSWORD, 4), ...over });
  const accessToken = () =>
    jwt.signAsync({
      sub: userId.toString(),
      sid: sessionId.toString(),
      role: Role.TRAVELER,
    });
  const contextFor = (token?: string) => {
    const request: { cookies: Record<string, string>; user?: unknown } = {
      cookies: token ? { [ACCESS_COOKIE]: token } : {},
    };
    const context = {
      getHandler: () => () => undefined,
      getClass: () => AuthController,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { context, request };
  };

  describe('registration (ACC-01)', () => {
    it('normalizes DTO input, records consent, and excludes password hashes from serialized users', async () => {
      users.create.mockResolvedValue(makeUser());
      const dto = plainToInstance(RegisterDto, {
        name: '  Ana ',
        email: 'ANA@EXAMPLE.COM ',
        password: PASSWORD,
        acceptTerms: true,
      });
      const result = await service.register(dto);
      expect(users.create).toHaveBeenCalledWith({
        name: 'Ana',
        email: 'ana@example.com',
        password: PASSWORD,
        termsAcceptedAt: expect.any(Date),
        emailVerification: {
          tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
          expiresAt: expect.any(Date),
        },
      });
      expect(result.toJSON()).not.toHaveProperty('passwordHash');
      expect(result.role).toBe(Role.TRAVELER);
    });
  });

  describe('email verification (ACC-02)', () => {
    it('emails a link whose token is stored only as a SHA-256 hash, valid 24 hours', async () => {
      users.create.mockResolvedValue(makeUser());
      await service.register(
        plainToInstance(RegisterDto, {
          name: 'Ana',
          email: 'ana@example.com',
          password: PASSWORD,
          acceptTerms: true,
        }),
      );
      const [to, , body] = mail.send.mock.calls[0];
      const token = /verify-email\?token=([a-f0-9]+)/.exec(body)![1];
      const stored = users.create.mock.calls[0][0].emailVerification!;
      expect(to).toBe('ana@example.com');
      expect(token).toHaveLength(64);
      expect(stored.tokenHash).toBe(sha256(token));
      expect(stored.tokenHash).not.toBe(token);
      const ttl = stored.expiresAt.getTime() - Date.now();
      expect(ttl).toBeGreaterThan(23.9 * 3600000);
      expect(ttl).toBeLessThanOrEqual(24 * 3600000);
    });

    it('does not send a link in production without PUBLIC_API_URL', async () => {
      const saved = { ...process.env };
      process.env.NODE_ENV = 'production';
      delete process.env.PUBLIC_API_URL;
      try {
        users.create.mockResolvedValue(makeUser());
        await service.register(
          plainToInstance(RegisterDto, {
            name: 'Ana',
            email: 'ana@example.com',
            password: PASSWORD,
            acceptTerms: true,
          }),
        );
        expect(mail.send).not.toHaveBeenCalled();
      } finally {
        process.env = saved;
      }
    });

    it('hashes the presented token before consuming it', async () => {
      users.verifyEmail.mockResolvedValue(makeUser());
      await expect(controller.verifyEmail('abc')).resolves.toEqual({
        message: 'Email verified',
      });
      expect(users.verifyEmail).toHaveBeenCalledWith(sha256('abc'));
    });

    it('rejects a missing token without touching storage', async () => {
      expect(() => controller.verifyEmail(undefined)).toThrow(
        'Invalid or expired verification link',
      );
      expect(users.verifyEmail).not.toHaveBeenCalled();
    });

    it('lets an unverified user log in', async () => {
      const hash = await bcrypt.hash(PASSWORD, 4);
      users.findByEmail.mockResolvedValue(
        makeUser({ passwordHash: hash, emailVerified: false }),
      );
      await expect(service.login(credentials())).resolves.toHaveProperty(
        'accessToken',
      );
    });
  });

  describe('login (ACC-04, ACC-05)', () => {
    it('rejects unknown email using the generic error', async () => {
      users.findByEmail.mockResolvedValue(null);
      await expect(service.login(credentials())).rejects.toThrow(
        'Invalid email or password',
      );
      expect(sessions.create).not.toHaveBeenCalled();
    });
    it('counts incorrect passwords without creating a session', async () => {
      const user = await validUser();
      users.findByEmail.mockResolvedValue(user);
      await expect(
        service.login(credentials('WrongPass1')),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(users.registerFailedLogin).toHaveBeenCalledWith(user);
      expect(sessions.create).not.toHaveBeenCalled();
    });
    it('rejects locked accounts with HTTP 423', async () => {
      users.findByEmail.mockResolvedValue(
        makeUser({ lockedUntil: new Date(Date.now() + 600000) }),
      );
      users.isLocked.mockReturnValue(true);
      await expect(service.login(credentials())).rejects.toMatchObject({
        status: HttpStatus.LOCKED,
      });
      expect(users.registerFailedLogin).not.toHaveBeenCalled();
      expect(sessions.create).not.toHaveBeenCalled();
    });
    it('rejects suspended accounts even with a correct password', async () => {
      users.findByEmail.mockResolvedValue(
        await validUser({ status: UserStatus.SUSPENDED }),
      );
      await expect(service.login(credentials())).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(sessions.create).not.toHaveBeenCalled();
    });
    it('rejects deactivated accounts', async () => {
      users.findByEmail.mockResolvedValue(
        await validUser({ status: UserStatus.DEACTIVATED }),
      );
      await expect(service.login(credentials())).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(sessions.create).not.toHaveBeenCalled();
    });
    it('creates a hashed refresh session and signs the correct JWT claims', async () => {
      const user = await validUser();
      users.findByEmail.mockResolvedValue(user);
      const result = await service.login(credentials());
      expect(users.findByEmail).toHaveBeenCalledWith(user.email, true);
      expect(users.resetLoginAttempts).toHaveBeenCalledWith(user);
      expect(result.refreshToken).toBeTruthy();
      expect(sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId,
          tokenHash: sha256(result.refreshToken),
        }),
      );
      expect(sessions.create.mock.calls[0][0]).not.toHaveProperty(
        'refreshToken',
      );
      expect(await jwt.verifyAsync(result.accessToken)).toMatchObject({
        sub: user.id,
        sid: sessionId.toString(),
        role: Role.TRAVELER,
      });
      expect(result.user.toJSON()).not.toHaveProperty('passwordHash');
    });
  });

  describe('refresh (ACC-06)', () => {
    it('rotates a refresh token and persists only its new hash', async () => {
      const session = makeSession();
      sessions.findOne.mockReturnValue(query(session));
      // Supports either current save() path or future atomic update path.
      sessions.findOneAndUpdate.mockImplementation((_filter, update) => {
        Object.assign(session, update.$set ?? update);
        return query(session);
      });
      users.findById.mockResolvedValue(makeUser());
      const result = await service.refresh('old-token');
      expect(result.refreshToken).not.toBe('old-token');
      expect(session.tokenHash).toBe(sha256(result.refreshToken));
      expect(
        session.save.mock.calls.length +
          sessions.findOneAndUpdate.mock.calls.length,
      ).toBeGreaterThan(0);
      expect(await jwt.verifyAsync(result.accessToken)).toMatchObject({
        sid: session.id,
      });
    });
    it('rejects missing refresh tokens', async () => {
      await expect(service.refresh(undefined)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
    it('rejects unknown refresh tokens', async () => {
      await expect(service.refresh('unknown')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
    it('revokes a rotated session if the user is suspended', async () => {
      sessions.findOne.mockReturnValue(query(makeSession()));
      sessions.findOneAndUpdate.mockReturnValue(query(makeSession()));
      users.findById.mockResolvedValue(
        makeUser({ status: UserStatus.SUSPENDED }),
      );
      await expect(service.refresh('old-token')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(sessions.updateOne).toHaveBeenCalledWith(
        expect.objectContaining({ _id: sessionId.toString(), revokedAt: null }),
        expect.objectContaining({ revokedAt: expect.any(Date) }),
      );
    });
    // Security regression: both reads can see the same old token before either save.
    // This is intentionally a normal test, not skipped or marked as expected-to-fail.
    it('allows only one concurrent refresh using the same token', async () => {
      sessions.findOne.mockImplementation(() => query(makeSession()));
      let consumed = false;
      sessions.findOneAndUpdate.mockImplementation((filter, update) => {
        if (consumed || filter.tokenHash !== sha256('same-token'))
          return query(null);
        consumed = true;
        return query(makeSession((update.$set ?? update) as Fields));
      });
      users.findById.mockResolvedValue(makeUser());
      const results = await Promise.allSettled([
        service.refresh('same-token'),
        service.refresh('same-token'),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
      expect(sessions.findOneAndUpdate.mock.calls[0]?.[0]).toMatchObject({
        tokenHash: sha256('same-token'),
        revokedAt: null,
      });
    });
  });

  describe('session authentication (ACC-06, ACC-15)', () => {
    it('accepts an active session and populates the request identity', async () => {
      sessions.findById.mockReturnValue(query(makeSession()));
      users.findById.mockResolvedValue(makeUser());
      const { context, request } = contextFor(await accessToken());
      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(request.user).toMatchObject({
        role: Role.TRAVELER,
        userId: userId.toString(),
      });
    });
    it.each([
      ['idle', { lastActivityAt: new Date(Date.now() - 31 * 60000) }],
      ['revoked', { revokedAt: new Date() }],
      ['expired', { expiresAt: new Date(Date.now() - 1000) }],
    ] as Array<[string, Fields]>)(
      'rejects a %s session',
      async (_label, over) => {
        sessions.findById.mockReturnValue(query(makeSession(over)));
        const { context } = contextFor(await accessToken());
        await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
          UnauthorizedException,
        );
        expect(users.findById).not.toHaveBeenCalled();
      },
    );
    it('rejects users suspended after login', async () => {
      sessions.findById.mockReturnValue(query(makeSession()));
      users.findById.mockResolvedValue(
        makeUser({ status: UserStatus.SUSPENDED }),
      );
      await expect(
        guard.canActivate(contextFor(await accessToken()).context),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
    it('rejects missing access cookies', async () => {
      await expect(
        guard.canActivate(contextFor().context),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
    it('rejects invalid access tokens', async () => {
      await expect(
        guard.canActivate(contextFor('not-a-jwt').context),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('logout (ACC-06)', () => {
    const response = () => ({ clearCookie: jest.fn() }) as unknown as Response;
    it('revokes the session using the refresh cookie', async () => {
      await controller.logout(
        {
          cookies: { [REFRESH_COOKIE]: 'some-refresh-token' },
        } as unknown as Request,
        response(),
      );
      expect(sessions.updateOne).toHaveBeenCalledWith(
        { tokenHash: sha256('some-refresh-token'), revokedAt: null },
        { revokedAt: expect.any(Date) },
      );
    });
    it('does not revoke any session if no cookies are sent', async () => {
      await controller.logout(
        { cookies: {} } as unknown as Request,
        response(),
      );
      expect(sessions.updateOne).not.toHaveBeenCalled();
      expect(sessions.updateMany).not.toHaveBeenCalled();
    });
    // Retain the original access-token-only logout expectation at the HTTP boundary.
    it('revokes the session when only the access cookie is available', async () => {
      await controller.logout(
        {
          cookies: { [ACCESS_COOKIE]: await accessToken() },
        } as unknown as Request,
        response(),
      );
      const calls = [
        ...sessions.updateOne.mock.calls,
        ...sessions.updateMany.mock.calls,
      ];
      expect(
        calls.some(([filter, update]) => {
          const filterText = JSON.stringify(filter);
          const revocation = (update.$set ?? update) as Fields;
          return (
            filterText.includes(sessionId.toString()) &&
            revocation.revokedAt instanceof Date
          );
        }),
      ).toBe(true);
    });
  });
});
