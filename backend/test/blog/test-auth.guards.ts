/**
 * TEST ONLY. Stand-ins for Member 1's JwtAuthGuard and Member 6's
 * OptionalJwtAuthGuard in the blog e2e harness (test/blog/helpers.ts swaps them
 * in with overrideGuard). Application code always uses the real guards;
 * test/blog/real-auth.e2e-spec.ts covers the real cookie login.
 *
 * They read two headers and put Member 1's AuthUser shape on req.user:
 *   x-user-id    the caller's ObjectId (24 hex)
 *   x-user-role  'user' (default, mapped to 'traveler'), 'traveler', 'admin',
 *                'airline_moderator' or 'hotel_moderator'
 * Roles are still checked by Member 1's real RolesGuard.
 */
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { AuthUser } from '../../src/auth/auth.types';
import { Role } from '../../src/enums/role.enum';
import { UserStatus } from '../../src/enums/user-status.enum';

export const USER_ID_HEADER = 'x-user-id';
export const USER_ROLE_HEADER = 'x-user-role';

/** The old test-header role names; 'user' is Member 1's 'traveler'. */
const ROLES: Record<string, Role> = {
  user: Role.TRAVELER,
  traveler: Role.TRAVELER,
  admin: Role.ADMIN,
  airline_moderator: Role.AIRLINE_MODERATOR,
  hotel_moderator: Role.HOTEL_MODERATOR,
};

type TestRequest = { headers: Record<string, string | string[] | undefined>; user?: AuthUser };

function header(req: TestRequest, name: string): string | undefined {
  const raw = req.headers[name];
  return (Array.isArray(raw) ? raw[0] : raw)?.trim() || undefined;
}

/** undefined when no x-user-id is sent; 401 on a malformed id or unknown role. */
export function userFromHeaders(req: TestRequest): AuthUser | undefined {
  const userId = header(req, USER_ID_HEADER);
  if (!userId) return undefined;
  if (!/^[a-f\d]{24}$/i.test(userId)) {
    throw new UnauthorizedException(`${USER_ID_HEADER} must be a 24-character hex ObjectId`);
  }
  const role = ROLES[header(req, USER_ROLE_HEADER) ?? 'user'];
  if (!role) throw new UnauthorizedException(`${USER_ROLE_HEADER} must be one of: ${Object.keys(ROLES).join(', ')}`);
  return {
    userId: userId.toLowerCase(),
    email: `${userId}@test.local`,
    role,
    status: UserStatus.ACTIVE,
    sessionId: 'test-session',
    mustChangePassword: false,
  };
}

/** Replaces JwtAuthGuard: no headers -> 401, like a missing cookie. */
@Injectable()
export class TestHeaderJwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<TestRequest>();
    const user = userFromHeaders(req);
    if (!user) throw new UnauthorizedException('Authentication required');
    req.user = user;
    return true;
  }
}

/** Replaces OptionalJwtAuthGuard: no headers -> guest, otherwise the same as above. */
@Injectable()
export class TestHeaderOptionalAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<TestRequest>();
    const user = userFromHeaders(req);
    if (user) req.user = user;
    return true;
  }
}
