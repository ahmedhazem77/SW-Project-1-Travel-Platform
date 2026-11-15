/**
 * ============================================================================
 *  !!!  TEMP until Member 1 merges  !!!
 * ============================================================================
 *  INSECURE TEST-ONLY AUTHENTICATION. MUST BE REPLACED BEFORE SUBMISSION.
 *
 *  This guard trusts two plain request headers:
 *      x-user-id    -> the caller's User ObjectId
 *      x-user-role  -> one of the Role values below
 *
 *  ANYONE can send any value in these headers and impersonate any user or
 *  an admin. It exists ONLY so Member 6's endpoints can be tested in Swagger
 *  before Member 1's real cookie/JWT guard exists.
 *
 *  How to replace it:
 *    1. Member 1 exports their real guard, roles decorator, current-user
 *       decorator and Role enum.
 *    2. Replace the body of this file with re-exports of Member 1's
 *       implementations under the same names (Role, AuthUser, Auth,
 *       OptionalAuth, CurrentUser), so Member 6's controllers need no changes.
 *    3. Remove the x-user-id / x-user-role @ApiHeader documentation.
 *  Suspended accounts are NOT blocked here (no User model yet); Member 1's
 *  real guard handles that.
 *
 *  Safety net: with NODE_ENV=production the app refuses to start while this
 *  guard is in use (see assertTestAuthAllowed).
 * ============================================================================
 */
import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ApiForbiddenResponse,
  ApiHeader,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Types } from 'mongoose';

/** Platform roles (project description, section 4). Guests have no role: they send no auth. */
export enum Role {
  USER = 'user',
  ADMIN = 'admin',
  AIRLINE_MODERATOR = 'airline_moderator',
  HOTEL_MODERATOR = 'hotel_moderator',
}

/** What controllers receive from @CurrentUser(). */
export interface AuthUser {
  id: Types.ObjectId;
  role: Role;
}

const USER_ID_HEADER = 'x-user-id';
const USER_ROLE_HEADER = 'x-user-role';
const ROLES_KEY = 'member6:roles';
const OPTIONAL_KEY = 'member6:optionalAuth';

type RequestWithUser = {
  headers: Record<string, string | string[] | undefined>;
  user?: AuthUser;
};

function headerValue(req: RequestWithUser, name: string): string | undefined {
  const raw = req.headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value?.trim() || undefined;
}

/** Reads the test headers. Returns undefined when no x-user-id is sent. Throws 401 on bad values. */
function readUserFromHeaders(req: RequestWithUser): AuthUser | undefined {
  const id = headerValue(req, USER_ID_HEADER);
  if (!id) return undefined;

  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw new UnauthorizedException(`${USER_ID_HEADER} must be a 24-character hex ObjectId`);
  }
  const role = (headerValue(req, USER_ROLE_HEADER) ?? Role.USER) as Role;
  if (!Object.values(Role).includes(role)) {
    throw new UnauthorizedException(
      `${USER_ROLE_HEADER} must be one of: ${Object.values(Role).join(', ')}`,
    );
  }
  return { id: new Types.ObjectId(id), role };
}

export const TEST_AUTH_IN_PRODUCTION_MESSAGE =
  'Refusing to start: the TEMP test-header auth guard (src/common/auth-placeholders.ts) trusts ' +
  'x-user-id / x-user-role headers that anyone can fake, so it must never run with NODE_ENV=production. ' +
  "Replace it with Member 1's real guard first.";

/** Throws when the test-header guard would run in production. */
export function assertTestAuthAllowed(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV?.trim().toLowerCase() === 'production') {
    throw new Error(TEST_AUTH_IN_PRODUCTION_MESSAGE);
  }
}

/**
 * TEMP: stands in for Member 1's JWT/cookie guard. Nest creates guards while
 * the app starts, so the constructor check stops a production start before
 * any request is served.
 */
@Injectable()
export class TestHeaderAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {
    assertTestAuthAllowed();
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const optional = this.reflector.getAllAndOverride<boolean>(OPTIONAL_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const user = readUserFromHeaders(req);
    if (!user) {
      if (optional) return true; // guest allowed
      throw new UnauthorizedException('Authentication required');
    }
    req.user = user;

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles?.length && !roles.includes(user.role)) {
      throw new ForbiddenException('You do not have permission to perform this action');
    }
    return true;
  }
}

const swaggerTestHeaders = (required: boolean) => [
  ApiHeader({
    name: USER_ID_HEADER,
    required,
    description: 'TEMP test auth (replaced by Member 1 cookie auth): caller User ObjectId',
  }),
  ApiHeader({
    name: USER_ROLE_HEADER,
    required: false,
    enum: Role,
    description: 'TEMP test auth: caller role (defaults to "user")',
  }),
];

/**
 * Requires an authenticated caller. Pass roles to restrict further,
 * e.g. `@Auth(Role.ADMIN)`. Without roles, any logged-in role is allowed.
 */
export function Auth(...roles: Role[]) {
  return applyDecorators(
    SetMetadata(ROLES_KEY, roles),
    UseGuards(TestHeaderAuthGuard),
    ...swaggerTestHeaders(true),
    ApiUnauthorizedResponse({ description: 'Not authenticated' }),
    ...(roles.length ? [ApiForbiddenResponse({ description: 'Role not allowed' })] : []),
  );
}

/**
 * Public endpoint that also recognises a logged-in caller if present
 * (e.g. GET /posts/:id lets the author see their own draft).
 */
export function OptionalAuth() {
  return applyDecorators(
    SetMetadata(OPTIONAL_KEY, true),
    UseGuards(TestHeaderAuthGuard),
    ...swaggerTestHeaders(false),
  );
}

/** Injects the authenticated user (or undefined on OptionalAuth routes for guests). */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser | undefined =>
    context.switchToHttp().getRequest<RequestWithUser>().user,
);
