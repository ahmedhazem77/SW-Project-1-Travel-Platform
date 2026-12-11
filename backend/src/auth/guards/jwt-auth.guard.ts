import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { SessionsService } from '../sessions.service';
import { UsersService } from '../../users/users.service';
import { UserDocument } from '../../users/user.schema';
import { UserStatus } from '../../enums/user-status.enum';
import { IdentityService } from '../identity.service';
import { JwtPayload } from '../auth.types';
import { SKIP_PASSWORD_CHANGE_KEY } from '../decorators/skip-password-change.decorator';
import { BOOKING_CREATE_PATH } from '../auth.constants';
import { ACCESS_COOKIE } from '../cookie.util';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly sessionsService: SessionsService,
    private readonly usersService: UsersService,
    private readonly identityService: IdentityService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const token: string | undefined = req.cookies?.[ACCESS_COOKIE];
    if (!token) throw new UnauthorizedException('Authentication required');

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const session = await this.sessionsService.findActiveById(payload.sid);
    if (!session) throw new UnauthorizedException('Session expired');

    let user: UserDocument;
    try {
      user = await this.usersService.findById(payload.sub);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException('Account suspended');
    }
    if (user.status === UserStatus.DEACTIVATED) {
      throw new UnauthorizedException('Account deactivated');
    }

    const skip = this.reflector.getAllAndOverride<boolean>(
      SKIP_PASSWORD_CHANGE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (user.mustChangePassword && !skip) {
      throw new ForbiddenException(
        'You must change your password before continuing',
      );
    }

    if (
      req.method === 'POST' &&
      user.emailVerified === false &&
      BOOKING_CREATE_PATH.test(String(req.originalUrl ?? req.url).split('?')[0])
    ) {
      throw new ForbiddenException('Verify your email address before booking');
    }

    req.user = await this.identityService.buildAuthUser(user, session.id);
    await this.sessionsService.touch(session);
    return true;
  }
}
