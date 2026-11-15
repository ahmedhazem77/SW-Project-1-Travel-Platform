import {
  BadRequestException,
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { isValidObjectId } from 'mongoose';

/**
 * Gets the logged-in user's id for Member 4's endpoints.
 *
 * 1) If Member 1's auth guard has run, it reads the id from req.user.
 * 2) TEMPORARY: until auth is ready, it reads the "x-user-id" header,
 *    so we can test in Swagger. Remove step 2 once auth is merged.
 */
export const CurrentUserId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const req = ctx.switchToHttp().getRequest();

    const fromAuth =
      req.user?.id ?? req.user?._id ?? req.user?.sub ?? req.user?.userId;

    const header = req.headers['x-user-id'];
    const fromHeader = Array.isArray(header) ? header[0] : header;

    const userId = fromAuth ? String(fromAuth) : fromHeader;

    if (!userId) {
      throw new UnauthorizedException('You must be logged in');
    }
    if (!isValidObjectId(userId)) {
      throw new BadRequestException('Invalid user id');
    }
    return userId;
  },
);
