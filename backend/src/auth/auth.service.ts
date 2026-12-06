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
  ) {}

  register(dto: RegisterDto) {
    return this.usersService.create({
      name: dto.name,
      email: dto.email,
      password: dto.password,
      termsAcceptedAt: new Date(),
    });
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
