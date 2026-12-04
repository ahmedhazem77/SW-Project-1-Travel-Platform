import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

/** ACC-02: unverified self-registered users may not create bookings or payments. */
export function assertEmailVerified(user: { emailVerified?: boolean }): void {
  if (user.emailVerified === false) {
    throw new ForbiddenException('Email not verified');
  }
}

/** Use after JwtAuthGuard, which sets req.user. */
@Injectable()
export class VerifiedUserGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest();
    assertEmailVerified(user ?? {});
    return true;
  }
}
