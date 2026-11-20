import {
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import { Role } from '../enums/role.enum';
import { UserStatus } from '../enums/user-status.enum';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { SessionsService } from './sessions.service';
import type { UserDocument } from '../users/user.schema';

const PASSWORD = 'Passw0rd1';
type SessionFromService = Awaited<
  ReturnType<SessionsService['create']>
>['session'];

describe('AuthService', () => {
  let service: AuthService;
  let jwt: JwtService;
  const users = {
    create: jest.fn<UsersService['create']>(),
    findByEmail: jest.fn<UsersService['findByEmail']>(),
    findById: jest.fn<UsersService['findById']>(),
    isLocked: jest.fn<UsersService['isLocked']>(),
    registerFailedLogin: jest.fn<UsersService['registerFailedLogin']>(),
    resetLoginAttempts: jest.fn<UsersService['resetLoginAttempts']>(),
  };
  const sessions = {
    create: jest.fn<SessionsService['create']>(),
    rotate: jest.fn<SessionsService['rotate']>(),
    revokeByRefreshToken:
      jest.fn<SessionsService['revokeByRefreshToken']>(),
  };

  const userId = new Types.ObjectId();
  const makeUser = (over: Record<string, unknown> = {}) => ({
    _id: userId,
    id: userId.toString(),
    name: 'Ana',
    email: 'ana@example.com',
    role: Role.TRAVELER,
    status: UserStatus.ACTIVE,
    passwordHash: '',
    mustChangePassword: false,
    lockedUntil: null,
    ...over,
  }) as UserDocument;
  const makeSession = (over: Record<string, unknown> = {}) => ({
    id: 'sess-1',
    _id: new Types.ObjectId(),
    userId,
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    lastActivityAt: new Date(),
    ...over,
  }) as unknown as SessionFromService;

  beforeEach(async () => {
    jest.resetAllMocks();
    jwt = new JwtService({ secret: 'test-secret' });
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: SessionsService, useValue: sessions },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    service = moduleRef.get(AuthService);

    users.isLocked.mockReturnValue(false);
    sessions.create.mockResolvedValue({
      session: makeSession(),
      refreshToken: 'refresh-token',
    });
  });

  describe('registration (ACC-01)', () => {
    it('creates a traveler with the accepted consent timestamp', async () => {
      const user = makeUser();
      users.create.mockResolvedValue(user);

      const result = await service.register({
        name: 'Ana',
        email: 'ana@example.com',
        password: PASSWORD,
        acceptTerms: true,
      });

      expect(users.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Ana',
          email: 'ana@example.com',
          password: PASSWORD,
          termsAcceptedAt: expect.any(Date),
        }),
      );
      expect(users.create.mock.calls[0][0].termsAcceptedAt).toBeInstanceOf(Date);
      expect(result).toBe(user);
      expect(result).toMatchObject({ role: Role.TRAVELER });
    });
  });

  describe('login (ACC-04, ACC-05)', () => {
    it('rejects an unknown email with the generic message', async () => {
      users.findByEmail.mockResolvedValue(null);
      await expect(
        service.login({ email: 'nobody@example.com', password: PASSWORD }),
      ).rejects.toThrow('Invalid email or password');
    });

    it('rejects a wrong password and counts the failure', async () => {
      const user = makeUser({ passwordHash: await bcrypt.hash(PASSWORD, 4) });
      users.findByEmail.mockResolvedValue(user);

      await expect(
        service.login({ email: user.email, password: 'WrongPass1' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(users.registerFailedLogin).toHaveBeenCalledWith(user);
    });

    it('rejects a locked account without checking the password', async () => {
      const user = makeUser({ lockedUntil: new Date(Date.now() + 10 * 60 * 1000) });
      users.findByEmail.mockResolvedValue(user);
      users.isLocked.mockReturnValue(true);

      await expect(
        service.login({ email: user.email, password: PASSWORD }),
      ).rejects.toMatchObject({ status: 423 });
      expect(users.registerFailedLogin).not.toHaveBeenCalled();
    });

    it('blocks a suspended account even with the right password', async () => {
      const user = makeUser({
        status: UserStatus.SUSPENDED,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      });
      users.findByEmail.mockResolvedValue(user);

      await expect(
        service.login({ email: user.email, password: PASSWORD }),
      ).rejects.toThrow('Account suspended');
    });

    it('logs in with correct credentials and creates a session', async () => {
      const user = makeUser({ passwordHash: await bcrypt.hash(PASSWORD, 4) });
      users.findByEmail.mockResolvedValue(user);

      const result = await service.login({
        email: user.email,
        password: PASSWORD,
      });

      expect(users.resetLoginAttempts).toHaveBeenCalledWith(user);
      expect(result.accessToken).toBeTruthy();
      expect(result.refreshToken).toBe('refresh-token');
      expect(sessions.create).toHaveBeenCalledWith(user.id);
    });
  });

  describe('refresh-token rotation (ACC-06)', () => {
    it('rotates the token through the session service', async () => {
      sessions.rotate.mockResolvedValue({
        session: makeSession(),
        refreshToken: 'new-token',
      });
      users.findById.mockResolvedValue(makeUser());

      const result = await service.refresh('old-token');

      expect(result.refreshToken).toBe('new-token');
      expect(sessions.rotate).toHaveBeenCalledWith('old-token');
    });

    it('lets only one of two concurrent requests with the same token succeed', async () => {
      sessions.rotate
        .mockResolvedValueOnce({
          session: makeSession(),
          refreshToken: 'new-token',
        })
        .mockResolvedValueOnce(null);
      users.findById.mockResolvedValue(makeUser());

      const results = await Promise.allSettled([
        service.refresh('same-token'),
        service.refresh('same-token'),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(sessions.rotate).toHaveBeenCalledTimes(2);
    });

    it('rejects a missing refresh token', async () => {
      await expect(service.refresh(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('logout (ACC-06)', () => {
    it('revokes by refresh token', async () => {
      await service.logout('some-refresh-token');
      expect(sessions.revokeByRefreshToken).toHaveBeenCalledWith(
        'some-refresh-token',
      );
    });

    it('does nothing when no cookies are sent', async () => {
      await service.logout(undefined);
      expect(sessions.revokeByRefreshToken).not.toHaveBeenCalled();
    });
  });
});