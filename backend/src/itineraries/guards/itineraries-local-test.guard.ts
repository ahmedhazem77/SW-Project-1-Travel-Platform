
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { Types } from 'mongoose';
import type { Request } from 'express';

type TestRequest = Request & {
  user?: {
    userId: string;
  };
};

@Injectable()
export class ItinerariesLocalTestGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<TestRequest>();

    const remoteAddress = request.socket.remoteAddress;

    const isLocal = [
      '127.0.0.1',
      '::1',
      '::ffff:127.0.0.1',
    ].includes(remoteAddress ?? '');

    const enabled =
      process.env.ITINERARIES_LOCAL_TEST_AUTH === 'true';

    const isProduction =
      process.env.NODE_ENV === 'production';

    if (!isLocal || !enabled || isProduction) {
      throw new UnauthorizedException(
        'Authentication is not configured',
      );
    }

    const userId = process.env.ITINERARIES_TEST_USER_ID;

    if (!userId || !Types.ObjectId.isValid(userId)) {
      throw new UnauthorizedException(
        'Invalid local test user configuration',
      );
    }

    request.user = { userId };

    return true;
  }
}
