
import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';

import {
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { Types } from 'mongoose';

import type { AuthUser as PlatformAuthUser } from '../auth/auth.types';
import { ACCESS_COOKIE } from '../auth/cookie.util';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role as PlatformRole } from '../enums/role.enum';

// Compatibility with Member 6's existing controllers.
export const Role = {
  USER: PlatformRole.TRAVELER,
  ADMIN: PlatformRole.ADMIN,
  AIRLINE_MODERATOR: PlatformRole.AIRLINE_MODERATOR,
  HOTEL_MODERATOR: PlatformRole.HOTEL_MODERATOR,
} as const;

export type Role = (typeof Role)[keyof typeof Role];

// Existing Member 6 services expect this structure.
export interface AuthUser {
  id: Types.ObjectId;
  role: Role;
}

type RequestWithUser = {
  cookies?: Record<string, string | undefined>;
  user?: PlatformAuthUser;
};

// Allows guests, but validates any supplied access cookie.
@Injectable()
export class OptionalJwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtAuthGuard: JwtAuthGuard,
  ) {}

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> {
    const req = context
      .switchToHttp()
      .getRequest<RequestWithUser>();

    if (!req.cookies?.[ACCESS_COOKIE]) {
      return true;
    }

    return this.jwtAuthGuard.canActivate(context);
  }
}

// Requires authentication and optionally specific roles.
export function Auth(...roles: Role[]) {
  return applyDecorators(
    Roles(...roles),
    UseGuards(JwtAuthGuard, RolesGuard),
    ApiUnauthorizedResponse({
      description: 'Not authenticated',
    }),
    ...(roles.length
      ? [
          ApiForbiddenResponse({
            description: 'Role not allowed',
          }),
        ]
      : []),
  );
}

// Public endpoint; recognizes real logged-in users.
export function OptionalAuth() {
  return applyDecorators(
    UseGuards(OptionalJwtAuthGuard),
  );
}

// Adapts Member 1's verified identity to Member 6's format.
export const CurrentUser = createParamDecorator(
  (
    _data: unknown,
    context: ExecutionContext,
  ): AuthUser | undefined => {
    const req = context
      .switchToHttp()
      .getRequest<RequestWithUser>();

    const platformUser = req.user;

    if (!platformUser) {
      return undefined;
    }

    const id = platformUser.userId;

    if (
      typeof id !== 'string' ||
      !/^[a-f\d]{24}$/i.test(id)
    ) {
      throw new UnauthorizedException(
        'Invalid authenticated user ID',
      );
    }

    return {
      id: new Types.ObjectId(id),
      role: platformUser.role,
    };
  },
);
