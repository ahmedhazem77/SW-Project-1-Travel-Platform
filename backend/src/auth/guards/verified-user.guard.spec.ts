import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { VerifiedUserGuard, assertEmailVerified } from './verified-user.guard';

const contextFor = (user: unknown) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as unknown as ExecutionContext;

describe('email verification gate (ACC-02)', () => {
  const guard = new VerifiedUserGuard();

  it('rejects an unverified user with 403 Email not verified', () => {
    expect(() =>
      guard.canActivate(contextFor({ emailVerified: false })),
    ).toThrow(new ForbiddenException('Email not verified'));
    expect(() => assertEmailVerified({ emailVerified: false })).toThrow(
      ForbiddenException,
    );
  });

  it('allows verified users', () => {
    expect(guard.canActivate(contextFor({ emailVerified: true }))).toBe(true);
  });
});
