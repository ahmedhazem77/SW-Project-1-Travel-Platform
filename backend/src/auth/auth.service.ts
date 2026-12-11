import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { UserDocument } from '../users/user.schema';
import { UserStatus } from '../enums/user-status.enum';
import { MailService } from '../mail/mail.service';
import { SessionsService } from './sessions.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from './auth.types';

const INVALID_CREDENTIALS = 'Invalid email or password';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly sessionsService: SessionsService,
    private readonly jwtService: JwtService,
    private readonly mail: MailService,
  ) {}

  async register(dto: RegisterDto) {
    const user = await this.usersService.create({
      name: dto.name,
      email: dto.email,
      password: dto.password,
      termsAcceptedAt: new Date(),
      emailVerified: false,
    });
    await this.sendVerification(user);
    return user;
  }

  /** ACC-02 */
  async sendVerification(user: UserDocument): Promise<void> {
    const token = await this.usersService.issueEmailVerification(user.id);
    await this.mail.send(
      user.email,
      'Verify your email address',
      `Hi ${user.name},\n\nConfirm your email address to start booking:\n${this.mail.appUrl}/verify-email?token=${token}\n\nThe link works for 24 hours.`,
    );
  }

  verifyEmail(token: string) {
    return this.usersService.verifyEmail(token);
  }

  /** ACC-07: callers get the same answer whether or not the email exists. */
  async forgotPassword(email: string): Promise<void> {
    const issued = await this.usersService.issuePasswordReset(email);
    if (!issued) return;
    await this.mail.send(
      issued.user.email,
      'Reset your password',
      `Hi ${issued.user.name},\n\nChoose a new password:\n${this.mail.appUrl}/reset-password?token=${issued.token}\n\nThe link works once and expires in 30 minutes. If you did not ask for it, ignore this email.`,
    );
  }

  resetPassword(token: string, newPassword: string) {
    return this.usersService.resetPasswordWithToken(token, newPassword);
  }

  async login(dto: LoginDto) {
    const user = await this.usersService.findByEmail(dto.email, true);
    if (!user) throw new UnauthorizedException(INVALID_CREDENTIALS);

    if (this.usersService.isLocked(user)) {
      throw this.lockoutError(user);
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      await this.usersService.registerFailedLogin(user);
      if (this.usersService.isLocked(user)) {
        throw this.lockoutError(user);
      }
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
    if (!refreshToken) throw new UnauthorizedException('Authentication required');

    const rotated = await this.sessionsService.rotate(refreshToken);
    if (!rotated) throw new UnauthorizedException('Session expired');

    let user: UserDocument;
    try {
      user = await this.usersService.findById(rotated.session.userId.toString());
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

async logout(
  refreshToken?: string,
  accessToken?: string,
): Promise<void> {
  if (refreshToken) {
    await this.sessionsService.revokeByRefreshToken(refreshToken);
  }

  if (!accessToken) return;

  let payload: JwtPayload;

  try {
    payload = await this.jwtService.verifyAsync<JwtPayload>(
      accessToken,
    );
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

  private lockoutError(user: UserDocument): HttpException {
    const minutes = Math.max(1, Math.ceil((user.lockedUntil!.getTime() - Date.now()) / 60000));
    return new HttpException(
      `Account locked after too many failed attempts. Try again in ${minutes} minute(s).`,
      HttpStatus.LOCKED,
    );
  }

  private signAccessToken(
    user: UserDocument,
    sessionId: string,
  ): Promise<string> {
    const payload: JwtPayload = { sub: user.id, sid: sessionId, role: user.role };
    return this.jwtService.signAsync(payload);
  }
}
