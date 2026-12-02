import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { UsersService } from '../users/users.service';
import { UserDocument } from '../users/user.schema';
import { UserStatus } from '../enums/user-status.enum';
import { Session, SessionDocument } from './schemas/session.schema';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { AuthUser } from './auth.types';
import {
  ACCESS_TTL_SECONDS,
  IDLE_TIMEOUT_MINUTES,
  REFRESH_TTL_DAYS,
} from './auth.constants';

// One generic message for every bad-credential case (ACC-04)
const INVALID_CREDENTIALS = 'Invalid email or password';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    @InjectModel(Session.name) private sessionModel: Model<SessionDocument>,
  ) {}

  // ---------- Registration (ACC-01) ----------

  async register(dto: RegisterDto) {
    const user = await this.usersService.create({
      name: dto.name.trim(),
      email: dto.email,
      password: dto.password,
      termsAcceptedAt: new Date(),
    });
    return { id: user._id, name: user.name, email: user.email, role: user.role };
  }

  // ---------- Login (ACC-04, ACC-05) ----------

  async login(dto: LoginDto) {
    const user = await this.usersService.findByEmail(dto.email, true);

    // Unknown email and self-deactivated accounts look like a wrong password
    if (!user || user.status === UserStatus.DEACTIVATED) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    // Locked accounts are rejected without checking the password (ACC-05)
    if (this.usersService.isLocked(user)) {
      const minutes = Math.ceil(
        (user.lockedUntil!.getTime() - Date.now()) / 60000,
      );
      throw new ForbiddenException(
        `Account temporarily locked. Try again in ${minutes} minute(s)`,
      );
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      await this.usersService.registerFailedLogin(user);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    // Checked after the password, so "suspended" is only revealed to
    // someone who actually knows the password
    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException('Account suspended');
    }

    await this.usersService.resetLoginAttempts(user);

    return {
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
      },
      tokens: await this.createSession(user),
    };
  }

  // ---------- Sessions & tokens (ACC-06, ACC-19) ----------

  // Creates a session row (hashed refresh token) and both tokens
  private async createSession(user: UserDocument) {
    const refreshToken = randomBytes(48).toString('hex');
    const session = await this.sessionModel.create({
      userId: user._id,
      tokenHash: this.hashToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000),
    });
    const accessToken = await this.signAccessToken(user.id, session.id);
    return { accessToken, refreshToken };
  }

  private signAccessToken(userId: string, sessionId: string) {
    return this.jwtService.signAsync(
      { sub: userId, sid: sessionId },
      { expiresIn: ACCESS_TTL_SECONDS },
    );
  }

  // Issues a new access token while the session is still valid----updated to rotate the token
  async refresh(refreshToken?: string) {
    if (!refreshToken) throw new UnauthorizedException('Authentication required');

    const now = new Date();
    const newRefreshToken = randomBytes(48).toString('hex');

    const session = await this.sessionModel.findOneAndUpdate(
      {
        tokenHash: this.hashToken(refreshToken),
        revokedAt: null,
        expiresAt: { $gt: now },
        lastActivityAt: { $gt: new Date(now.getTime() - IDLE_TIMEOUT_MINUTES * 60 * 1000) },
      },
      { $set: { tokenHash: this.hashToken(newRefreshToken), lastActivityAt: now } },
      { new: true },
    );
    if (!session) throw new UnauthorizedException('Session expired');

    const user = await this.loadActiveUser(session.userId.toString());
    return {
      accessToken: await this.signAccessToken(user.id, session.id),
      refreshToken: newRefreshToken,
    };
  }

  // Revokes the current session, found by refresh token and/or by the session id
  // inside the access token, so logout works even if one cookie is missing
  async logout(refreshToken?: string, accessToken?: string) {
    const matches: Record<string, unknown>[] = [];
    if (refreshToken) matches.push({ tokenHash: this.hashToken(refreshToken) });

    const sessionId = await this.sessionIdFromAccessToken(accessToken);
    if (sessionId) matches.push({ _id: new Types.ObjectId(sessionId) });

    if (!matches.length) return;
    await this.sessionModel.updateMany(
      { $or: matches, revokedAt: null },
      { revokedAt: new Date() },
    );
  }

  private async sessionIdFromAccessToken(token?: string): Promise<string | null> {
    if (!token) return null;
    try {
      const payload = await this.jwtService.verifyAsync<{ sid: string }>(token, {
        ignoreExpiration: true,
      });
      return isValidObjectId(payload.sid) ? payload.sid : null;
    } catch {
      return null;
    }
  }

  // Revokes every active session of a user (self-deactivation, admin password reset)
  async revokeAllSessions(userId: string | Types.ObjectId) {
    await this.sessionModel.updateMany(
      { userId: new Types.ObjectId(userId), revokedAt: null },
      { revokedAt: new Date() },
    );
  }

  // Used by JwtAuthGuard on every protected request
  async authenticate(accessToken?: string): Promise<AuthUser> {
    if (!accessToken) throw new UnauthorizedException('Authentication required');

    let payload: { sub: string; sid: string };
    try {
      payload = await this.jwtService.verifyAsync<{ sub: string; sid: string }>(
        accessToken,
      );
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const session = isValidObjectId(payload.sid)
      ? await this.sessionModel.findById(payload.sid)
      : null;
    if (
      !this.isSessionValid(session) ||
      session.userId.toString() !== payload.sub
    ) {
      throw new UnauthorizedException('Session expired');
    }

    // Suspended or deactivated accounts are blocked on every request (ACC-15)
    const user = await this.loadActiveUser(payload.sub);
    await this.touchSession(session._id);

    return {
      userId: user._id,
      role: user.role,
      sessionId: session.id,
      mustChangePassword: user.mustChangePassword,
    };
  }

  // ---------- Profile & password (ACC-04, ACC-08, ACC-19) ----------

  async me(userId: Types.ObjectId) {
    const user = await this.usersService.findById(userId.toString());
    return {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      phone: user.phone,
      preferredCurrency: user.preferredCurrency,
      mustChangePassword: user.mustChangePassword,
    };
  }

  async changePassword(userId: Types.ObjectId, dto: ChangePasswordDto) {
    await this.usersService.changePassword(
      userId.toString(),
      dto.currentPassword,
      dto.newPassword,
    );
    return { message: 'Password changed successfully' };
  }

  // ---------- Helpers ----------

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  // Valid = exists, not revoked, not expired, active within the idle window
  private isSessionValid(
    session: SessionDocument | null,
  ): session is SessionDocument {
    if (!session || session.revokedAt) return false;
    const now = Date.now();
    return (
      session.expiresAt.getTime() > now &&
      session.lastActivityAt.getTime() > now - IDLE_TIMEOUT_MINUTES * 60 * 1000
    );
  }

  private touchSession(sessionId: Types.ObjectId) {
    return this.sessionModel.updateOne(
      { _id: sessionId },
      { lastActivityAt: new Date() },
    );
  }

  private async loadActiveUser(userId: string): Promise<UserDocument> {
    let user: UserDocument;
    try {
      user = await this.usersService.findById(userId);
    } catch {
      throw new UnauthorizedException('Authentication required');
    }
    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException('Account suspended');
    }
    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Authentication required');
    }
    return user;
  }
}