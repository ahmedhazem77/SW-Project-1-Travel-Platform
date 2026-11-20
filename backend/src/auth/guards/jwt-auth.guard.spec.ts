import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import { Role } from '../../enums/role.enum';
import { UserStatus } from '../../enums/user-status.enum';
import type { UserDocument } from '../../users/user.schema';
import { UsersService } from '../../users/users.service';
import { IdentityService } from '../identity.service';
import { ACCESS_COOKIE } from '../cookie.util';
import { SessionsService } from '../sessions.service';
import type { SessionDocument } from '../schemas/session.schema';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  const userId = new Types.ObjectId();
  const sessionId = new Types.ObjectId().toString();
  const jwt = new JwtService({ secret: 'test-secret' });
  const sessions = {
    findActiveById: jest.fn<SessionsService['findActiveById']>(),
    touch: jest.fn<SessionsService['touch']>(),
  };
  const users = {
    findById: jest.fn<UsersService['findById']>(),
  };
  const identity = {
    buildAuthUser: jest.fn<IdentityService['buildAuthUser']>(),
  };
  let guard: JwtAuthGuard;

  const makeUser = (
    status: UserStatus = UserStatus.ACTIVE,
  ) =>
    ({
      id: userId.toString(),
      email: 'ana@example.com',
      role: Role.TRAVELER,
      status,
      mustChangePassword: false,
    }) as UserDocument;
  const makeSession = () =>
    ({
      id: sessionId,
      _id: new Types.ObjectId(sessionId),
      userId,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      lastActivityAt: new Date(),
    }) as unknown as SessionDocument;
  const contextWithCookie = (
    accessToken?: string,
  ): { context: ExecutionContext; request: { cookies: Record<string, string>; user?: unknown } } => {
    const request: { cookies: Record<string, string>; user?: unknown } = {
      cookies: accessToken ? { [ACCESS_COOKIE]: accessToken } : {},
    };
    const handler = () => undefined;
    class TestController {}
    const context = {
      getHandler: () => handler,
      getClass: () => TestController,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { context, request };
  };
  const accessToken = () =>
    jwt.signAsync({
      sub: userId.toString(),
      sid: sessionId,
      role: Role.TRAVELER,
    });

  beforeEach(() => {
    jest.resetAllMocks();
    guard = new JwtAuthGuard(
      jwt,
      sessions as unknown as SessionsService,
      users as unknown as UsersService,
      identity as unknown as IdentityService,
      new Reflector(),
    );
    sessions.touch.mockResolvedValue(undefined);
    identity.buildAuthUser.mockResolvedValue({
      userId: userId.toString(),
      email: 'ana@example.com',
      role: Role.TRAVELER,
      status: UserStatus.ACTIVE,
      sessionId,
      mustChangePassword: false,
    });
  });

  it('authenticates an active user with an active session cookie', async () => {
    sessions.findActiveById.mockResolvedValue(makeSession());
    users.findById.mockResolvedValue(makeUser());
    const { context, request } = contextWithCookie(await accessToken());

    await expect(guard.canActivate(context)).resolves.toBe(true);

    expect(request.user).toMatchObject({
      userId: userId.toString(),
      sessionId,
    });
    expect(sessions.touch).toHaveBeenCalledWith(
      expect.objectContaining({ id: sessionId }),
    );
  });

  it('rejects a request without the access cookie', async () => {
    const { context } = contextWithCookie();

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects an invalid access token', async () => {
    const { context } = contextWithCookie('invalid-token');

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a token with no active session', async () => {
    sessions.findActiveById.mockResolvedValue(null);
    const { context } = contextWithCookie(await accessToken());

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(users.findById).not.toHaveBeenCalled();
  });

  it('blocks a user suspended after login', async () => {
    sessions.findActiveById.mockResolvedValue(makeSession());
    users.findById.mockResolvedValue(makeUser(UserStatus.SUSPENDED));
    const { context } = contextWithCookie(await accessToken());

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('rejects a deactivated user after login', async () => {
    sessions.findActiveById.mockResolvedValue(makeSession());
    users.findById.mockResolvedValue(makeUser(UserStatus.DEACTIVATED));
    const { context } = contextWithCookie(await accessToken());

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
