import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { jest } from '@jest/globals';
import { Role } from '../../enums/role.enum';
import { RolesGuard } from './roles.guard';

describe('RolesGuard (role-based access)', () => {
  const contextFor = (role: Role) =>
    ({
      getHandler: () => null,
      getClass: () => null,
      switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
    }) as unknown as ExecutionContext;

  const guardRequiring = (roles: Role[] | undefined) =>
    new RolesGuard({
      getAllAndOverride: jest
        .fn<
          (
            metadataKey: string,
            targets: Function[],
          ) => Role[] | undefined
        >()
        .mockReturnValue(roles),
    } as unknown as Reflector);

  it('allows a user whose role is listed', () => {
    expect(guardRequiring([Role.ADMIN]).canActivate(contextFor(Role.ADMIN))).toBe(true);
  });

  it('rejects a traveler on an admin-only route', () => {
    expect(() => guardRequiring([Role.ADMIN]).canActivate(contextFor(Role.TRAVELER))).toThrow(
      ForbiddenException,
    );
  });

  it('rejects a moderator on an admin-only route', () => {
    expect(() =>
      guardRequiring([Role.ADMIN]).canActivate(contextFor(Role.HOTEL_MODERATOR)),
    ).toThrow(ForbiddenException);
  });

  it('allows any role when no roles are required', () => {
    expect(guardRequiring(undefined).canActivate(contextFor(Role.TRAVELER))).toBe(true);
  });
});