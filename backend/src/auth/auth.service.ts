import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { UserDocument } from '../users/user.schema';
import { UserStatus } from '../enums/user-status.enum';
import { MailService } from '../notifications/mail.service';
import { SessionsService } from './sessions.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from './auth.types';

const INVALID_CREDENTIALS = 'Invalid email or password';
const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;
const RESET_COOLDOWN_MS = 60 * 1000;
const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly sessionsService: SessionsService,
    private readonly jwtService: JwtService,
    private readonly mailService: MailService,
  ) {}

  async register(dto: RegisterDto) {
    const token = randomBytes(32).toString('hex');
    const user = await this.usersService.create({
      name: dto.name,
      email: dto.email,
      password: dto.password,
      termsAcceptedAt: new Date(),
      emailVerification: {
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS),
      },
    });
    // MailService never throws, so a mail failure cannot fail registration.
    const base = this.publicApiUrl();
    if (base) {
      await this.mailService.send(
        user.email,
        'Verify your email',
        `Welcome ${user.name}! Confirm your email within 24 hours:\n${base}/api/auth/verify-email?token=${token}`,
      );
    }
    return user;
  }

  // No localhost fallback in production: a wrong link is worse than no email.
  private publicApiUrl(): string | null {
    const configured = process.env.PUBLIC_API_URL;
    if (configured) return configured.replace(/\/+$/, '');
    if (process.env.NODE_ENV !== 'production') return 'http://localhost:3000';
    this.logger.warn('PUBLIC_API_URL is not set; verification email not sent');
    return null;
  }

  async verifyEmail(token: string) {
    await this.usersService.verifyEmail(sha256(token));
    return { message: 'Email verified' };
  }

  // Identical result whether or not the email exists, or the cooldown applied
  // (no account enumeration). Mail is not awaited so timing does not differ.
  async forgotPassword(email: string) {
    const token = randomBytes(32).toString('hex');
    const now = Date.now();
    const user = await this.usersService.setPasswordResetToken(
      email,
      sha256(token),
      new Date(now + RESET_TTL_MS),
      new Date(now + RESET_TTL_MS - RESET_COOLDOWN_MS),
    );
    if (user) {
      this.mailService
        .send(
          user.email,
          'Reset your password',
          `Your password reset token (valid for 30 minutes): ${token}\nIf you did not request this, ignore this email.`,
        )
        .catch(() => this.logger.warn('Password reset email failed to send'));
    }
    return {
      message:
        'If that email is registered, password reset instructions have been sent',
    };
  }

  async resetPassword(token: string, password: string) {
    await this.usersService.resetPassword(sha256(token), password);
    return { message: 'Password reset' };
  }

  async login(dto: LoginDto) {
    const user = await this.usersService.findByEmail(dto.email, true);
    if (!user) throw new UnauthorizedException(INVALID_CREDENTIALS);

    if (this.usersService.isLocked(user)) {
      const minutes = Math.ceil(
        (user.lockedUntil!.getTime() - Date.now()) / 60000,
      );
      throw new HttpException(
        `Account locked after too many failed attempts. Try again in ${minutes} minute(s).`,
        HttpStatus.LOCKED,
      );
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      await this.usersService.registerFailedLogin(user);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException('Account suspended');
    }
    if (user.status === UserStatus.DEACTIVATED) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    await this.usersService.resetLoginAttempts(user);

    const { session, refreshToken } = await this.sessionsService.create(
      user.id,
    );
    const accessToken = await this.signAccessToken(user, session.id);
    return { user, accessToken, refreshToken };
  }

  async refresh(refreshToken?: string) {
    if (!refreshToken)
      throw new UnauthorizedException('Authentication required');

    const rotated = await this.sessionsService.rotate(refreshToken);
    if (!rotated) throw new UnauthorizedException('Session expired');

    let user: UserDocument;
    try {
      user = await this.usersService.findById(
        rotated.session.userId.toString(),
      );
    } catch {
      throw new UnauthorizedException('Session expired');
    }
    if (user.status !== UserStatus.ACTIVE) {
      await this.sessionsService.revoke(rotated.session.id);
      throw new UnauthorizedException('Session expired');
    }

    const accessToken = await this.signAccessToken(user, rotated.session.id);
    return { accessToken, refreshToken: rotated.refreshToken };
  }

  async logout(refreshToken?: string, accessToken?: string): Promise<void> {
    if (refreshToken) {
      await this.sessionsService.revokeByRefreshToken(refreshToken);
    }

    if (!accessToken) return;

    let payload: JwtPayload;

    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(accessToken);
    } catch {
      return;
    }

    if (
      typeof payload.sid === 'string' &&
      /^[a-fA-F0-9]{24}$/.test(payload.sid)
    ) {
      await this.sessionsService.revoke(payload.sid);
    }
  }

  private signAccessToken(
    user: UserDocument,
    sessionId: string,
  ): Promise<string> {
    const payload: JwtPayload = {
      sub: user.id,
      sid: sessionId,
      role: user.role,
    };
    return this.jwtService.signAsync(payload);
  }
}
