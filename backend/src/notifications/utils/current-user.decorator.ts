import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthUser } from '../../auth/auth.types';

/**
 * Gets the logged-in user's id for Member 4's endpoints.
 *
 * Member 1's JwtAuthGuard checks the "access_token" cookie and puts the
 * user on req.user ({ userId, role, ... }). This decorator only reads it.
 * There is NO header fallback: a request without a valid login is refused.
 * Always use it together with @UseGuards(JwtAuthGuard).
 */
export const CurrentUserId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const user = ctx.switchToHttp().getRequest<{ user?: AuthUser }>().user;
    if (!user?.userId) {
      throw new UnauthorizedException('Authentication required');
    }
    return String(user.userId);
  },
);
