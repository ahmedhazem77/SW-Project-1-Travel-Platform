import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { Role } from '../enums/role.enum';
import { UserStatus } from '../enums/user-status.enum';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { Session } from './schemas/session.schema';

const PASSWORD = 'Passw0rd1';
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

describe('AuthService', () => {
  let service: AuthService;
  let jwt: JwtService;
  const users = {
    create: jest.fn(),
    findByEmail: jest.fn(),
    findById: jest.fn(),
    isLocked: jest.fn(),
    registerFailedLogin: jest.fn(),
    resetLoginAttempts: jest.fn(),
  };
  const sessions = {
    create: jest.fn(),
    findById: jest.fn(),
    findOneAndUpdate: jest.fn(),
    updateOne: jest.fn(),
    updateMany: jest.fn(),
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
  });
  const makeSession = (over: Record<string, unknown> = {}) => ({
    id: 'sess-1',
    _id: new Types.ObjectId(),
    userId,
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    lastActivityAt: new Date(),
    ...over,
  });

  beforeEach(async () => {
    jest.resetAllMocks();
    jwt = new JwtService({ secret: 'test-secret' });
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: JwtService, useValue: jwt },
        { provide: getModelToken(Session.name), useValue: sessions },
      ],
    }).compile();
    service = moduleRef.get(AuthService);

    users.isLocked.mockReturnValue(false);
    sessions.create.mockResolvedValue({ id: 'sess-1' });
    sessions.updateOne.mockResolvedValue({});
    sessions.updateMany.mockResolvedValue({});
  });

  describe('registration (ACC-01)', () => {
    it('creates a traveler with consent timestamp and returns no password data', async () => {
      users.create.mockResolvedValue(makeUser({ passwordHash: 'x' }));

      const result = await service.register({
        name: '  Ana ',
        email: 'ana@example.com',
        password: PASSWORD,
        termsAccepted: true,
      });

      expect(users.create).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Ana', email: 'ana@example.com', password: PASSWORD }),
      );
      expect(users.create.mock.calls[0][0].termsAcceptedAt).toBeInstanceOf(Date);
      expect(result).not.toHaveProperty('passwordHash');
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
      ).rejects.toBeInstanceOf(ForbiddenException);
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

    it('logs in with correct credentials and creates a hashed session', async () => {
      const user = makeUser({ passwordHash: await bcrypt.hash(PASSWORD, 4) });
      users.findByEmail.mockResolvedValue(user);

      const { tokens } = await service.login({ email: user.email, password: PASSWORD });

      expect(users.resetLoginAttempts).toHaveBeenCalledWith(user);
      expect(tokens.accessToken).toBeTruthy();
      // only the hash of the refresh token is stored
      expect(sessions.create.mock.calls[0][0].tokenHash).toBe(sha256(tokens.refreshToken));
    });
  });

  describe('refresh-token rotation (ACC-06)', () => {
    it('rotates the token and uses an atomic filter', async () => {
      sessions.findOneAndUpdate.mockResolvedValue(makeSession());
      users.findById.mockResolvedValue(makeUser());

      const result = await service.refresh('old-token');

      expect(result.refreshToken).not.toBe('old-token');
      const [filter, update] = sessions.findOneAndUpdate.mock.calls[0];
      expect(filter).toMatchObject({ tokenHash: sha256('old-token'), revokedAt: null });
      expect(update.$set.tokenHash).toBe(sha256(result.refreshToken));
    });

    it('lets only one of two concurrent requests with the same token succeed', async () => {
      sessions.findOneAndUpdate.mockResolvedValueOnce(makeSession()).mockResolvedValue(null);
      users.findById.mockResolvedValue(makeUser());

      const results = await Promise.allSettled([
        service.refresh('same-token'),
        service.refresh('same-token'),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    });

    it('rejects a missing refresh token', async () => {
      await expect(service.refresh(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('session expiration and suspension (ACC-06, ACC-15)', () => {
    const accessToken = () => jwt.signAsync({ sub: userId.toString(), sid: 'a'.repeat(24) });

    it('accepts an active session', async () => {
      sessions.findById.mockResolvedValue(makeSession());
      users.findById.mockResolvedValue(makeUser());

      const actor = await service.authenticate(await accessToken());
      expect(actor).toMatchObject({ role: Role.TRAVELER });
    });

    it('rejects a session idle for more than 30 minutes', async () => {
      sessions.findById.mockResolvedValue(
        makeSession({ lastActivityAt: new Date(Date.now() - 31 * 60 * 1000) }),
      );
      await expect(service.authenticate(await accessToken())).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('rejects a revoked session', async () => {
      sessions.findById.mockResolvedValue(makeSession({ revokedAt: new Date() }));
      await expect(service.authenticate(await accessToken())).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('rejects an expired session', async () => {
      sessions.findById.mockResolvedValue(
        makeSession({ expiresAt: new Date(Date.now() - 1000) }),
      );
      await expect(service.authenticate(await accessToken())).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('blocks a user who was suspended after logging in', async () => {
      sessions.findById.mockResolvedValue(makeSession());
      users.findById.mockResolvedValue(makeUser({ status: UserStatus.SUSPENDED }));

      await expect(service.authenticate(await accessToken())).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('rejects a request with no token', async () => {
      await expect(service.authenticate(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('logout (ACC-06)', () => {
    it('revokes the session from the access token when the refresh cookie is missing', async () => {
      const sid = new Types.ObjectId().toString();
      const token = await jwt.signAsync({ sub: userId.toString(), sid });

      await service.logout(undefined, token);

      const [filter, update] = sessions.updateMany.mock.calls[0];
      expect(filter.$or).toEqual([{ _id: new Types.ObjectId(sid) }]);
      expect(filter.revokedAt).toBeNull();
      expect(update.revokedAt).toBeInstanceOf(Date);
    });

    it('revokes by refresh token when only that cookie is present', async () => {
      await service.logout('some-refresh-token', undefined);
      expect(sessions.updateMany.mock.calls[0][0].$or).toEqual([
        { tokenHash: sha256('some-refresh-token') },
      ]);
    });

    it('does nothing when no cookies are sent', async () => {
      await service.logout(undefined, undefined);
      expect(sessions.updateMany).not.toHaveBeenCalled();
    });
  });
});