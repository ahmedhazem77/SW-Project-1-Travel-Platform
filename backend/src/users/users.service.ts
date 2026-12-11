import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { User, UserDocument } from './user.schema';
import { Role } from '../enums/role.enum';
import { UserStatus } from '../enums/user-status.enum';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { QueryUsersDto } from './dto/query-users.dto';
import { SessionsService } from '../auth/sessions.service';
import { AccountIntegrationsService } from './account-integrations.service';

const SALT_ROUNDS = 10;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const PAGE_SIZE = 10;
const VERIFY_HOURS = 24;
const RESET_MINUTES = 30;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const newToken = () => randomBytes(32).toString('hex');

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role?: Role;
  mustChangePassword?: boolean;
  termsAcceptedAt?: Date;
  emailVerified?: boolean;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly sessionsService: SessionsService,
    private readonly integrations: AccountIntegrationsService,
  ) {}

  async create(input: CreateUserInput): Promise<UserDocument> {
    const email = input.email.toLowerCase().trim();

    if (await this.userModel.exists({ email })) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);

    return this.userModel.create({
      name: input.name,
      email,
      passwordHash,
      role: input.role ?? Role.TRAVELER,
      mustChangePassword: input.mustChangePassword ?? false,
      termsAcceptedAt: input.termsAcceptedAt,
      emailVerified: input.emailVerified ?? true,
    });
  }

  /** Compensation for a failed multi-step create (e.g. moderator without assignment). */
  async remove(id: string): Promise<void> {
    await this.userModel.deleteOne({ _id: id }).exec();
  }

  async findByEmail(
    email: string,
    withPassword = false,
  ): Promise<UserDocument | null> {
    const query = this.userModel.findOne({ email: email.toLowerCase().trim() });
    if (withPassword) query.select('+passwordHash');
    return query.exec();
  }

  /** Name and email for many users in one query, keyed by id string. */
  async findContacts(ids: string[]): Promise<Map<string, { name: string; email: string }>> {
    const valid = [...new Set(ids)].filter((id) => isValidObjectId(id));
    if (!valid.length) return new Map();
    const rows = await this.userModel
      .find({ _id: { $in: valid } }, { name: 1, email: 1 })
      .lean<{ _id: { toString(): string }; name: string; email: string }[]>()
      .exec();
    return new Map(rows.map((r) => [r._id.toString(), { name: r.name, email: r.email }]));
  }

  async findById(id: string, withPassword = false): Promise<UserDocument> {
    if (!isValidObjectId(id)) throw new NotFoundException('User not found');

    const query = this.userModel.findById(id);
    if (withPassword) query.select('+passwordHash');
    const user = await query.exec();

    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<UserDocument> {
    if (dto.preferredCurrency !== undefined) {
      const supported = await this.integrations.getSupportedCurrencies();
      if (!supported.includes(dto.preferredCurrency)) {
        throw new BadRequestException(
          `Unsupported currency. Supported: ${supported.join(', ')}`,
        );
      }
    }

    const user = await this.findById(userId);

    if (dto.name !== undefined) user.name = dto.name;
    if (dto.phone !== undefined) user.phone = dto.phone;
    if (dto.preferredCurrency !== undefined) {
      user.preferredCurrency = dto.preferredCurrency;
    }

    return user.save();
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentSessionId?: string,
  ): Promise<void> {
    const user = await this.findById(userId, true);

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) throw new BadRequestException('Current password is incorrect');

    user.passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    user.mustChangePassword = false;
    await user.save();

    await this.sessionsService.revokeAllForUser(userId, currentSessionId);
  }

  async setTemporaryPassword(
    targetId: string,
    temporaryPassword: string,
  ): Promise<UserDocument> {
    const user = await this.findById(targetId);

    if (user.role === Role.ADMIN) {
      throw new BadRequestException('Admin passwords cannot be reset this way');
    }

    user.passwordHash = await bcrypt.hash(temporaryPassword, SALT_ROUNDS);
    user.mustChangePassword = true;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    const saved = await user.save();

    await this.sessionsService.revokeAllForUser(targetId);
    return saved;
  }

  async deactivateSelf(userId: string): Promise<void> {
    const user = await this.findById(userId);

    if (user.role === Role.ADMIN) {
      throw new BadRequestException('Admin accounts cannot be deactivated');
    }
    if (user.status === UserStatus.DEACTIVATED) {
      throw new ConflictException('Account is already deactivated');
    }

    const [hasFlights, hasHotels] = await Promise.all([
      this.integrations.hasUpcomingConfirmedFlightBookings(userId),
      this.integrations.hasUpcomingConfirmedHotelBookings(userId),
    ]);

    if (hasFlights || hasHotels) {
      throw new ConflictException(
        'Account cannot be deactivated while you have upcoming confirmed bookings',
      );
    }

    user.status = UserStatus.DEACTIVATED;
    user.deactivatedAt = new Date();
    await user.save();

    await this.sessionsService.revokeAllForUser(userId);
  }

  /** ACC-02: a new link replaces any earlier one. Returns the raw token to email. */
  async issueEmailVerification(userId: string): Promise<string> {
    const token = newToken();
    await this.userModel.updateOne(
      { _id: userId },
      {
        emailVerificationTokenHash: sha256(token),
        emailVerificationExpires: new Date(Date.now() + VERIFY_HOURS * 3600_000),
      },
    );
    return token;
  }

  async verifyEmail(token: string): Promise<void> {
    const user = await this.userModel.findOneAndUpdate(
      {
        emailVerificationTokenHash: sha256(token),
        emailVerificationExpires: { $gt: new Date() },
      },
      {
        emailVerified: true,
        $unset: { emailVerificationTokenHash: '', emailVerificationExpires: '' },
      },
    );
    if (!user) throw new BadRequestException('Verification link is invalid or has expired');
  }

  /** ACC-07: undefined when no active account has that email. A new token replaces the old one. */
  async issuePasswordReset(
    email: string,
  ): Promise<{ user: UserDocument; token: string } | undefined> {
    const user = await this.findByEmail(email);
    if (!user || user.status !== UserStatus.ACTIVE) return undefined;
    const token = newToken();
    user.passwordResetTokenHash = sha256(token);
    user.passwordResetExpires = new Date(Date.now() + RESET_MINUTES * 60_000);
    await user.save();
    return { user, token };
  }

  /** Single use: the atomic match-and-clear lets only one request redeem a token. */
  async resetPasswordWithToken(token: string, newPassword: string): Promise<void> {
    const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    const user = await this.userModel.findOneAndUpdate(
      {
        passwordResetTokenHash: sha256(token),
        passwordResetExpires: { $gt: new Date() },
        status: UserStatus.ACTIVE,
      },
      {
        passwordHash,
        mustChangePassword: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
        $unset: { passwordResetTokenHash: '', passwordResetExpires: '' },
      },
    );
    if (!user) throw new BadRequestException('Reset link is invalid or has expired');
    await this.sessionsService.revokeAllForUser(user.id);
  }

  isLocked(user: UserDocument): boolean {
    return !!user.lockedUntil && user.lockedUntil > new Date();
  }

  async registerFailedLogin(user: UserDocument): Promise<void> {
    if (user.lockedUntil && user.lockedUntil <= new Date()) {
      user.failedLoginAttempts = 0;
      user.lockedUntil = null;
    }

    user.failedLoginAttempts += 1;

    if (user.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
      user.lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
    }

    await user.save();
  }

  async resetLoginAttempts(user: UserDocument): Promise<void> {
    if (user.failedLoginAttempts === 0 && !user.lockedUntil) return;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    await user.save();
  }

  async findAll(query: QueryUsersDto) {
    const page = query.page ?? 1;
    const filter: Record<string, unknown> = {};

    if (query.role) filter.role = query.role;
    if (query.status) filter.status = query.status;

    if (query.search) {
      const pattern = new RegExp(this.escapeRegex(query.search), 'i');
      filter.$or = [{ name: pattern }, { email: pattern }];
    }

    const [data, total] = await Promise.all([
      this.userModel
        .find(filter)
        .select('name email role status createdAt')
        .sort({ createdAt: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .exec(),
      this.userModel.countDocuments(filter).exec(),
    ]);

    return {
      data,
      total,
      page,
      limit: PAGE_SIZE,
      totalPages: Math.ceil(total / PAGE_SIZE),
    };
  }

  async suspend(targetId: string): Promise<UserDocument> {
    const user = await this.findById(targetId);

    if (user.role === Role.ADMIN) {
      throw new BadRequestException('Admin accounts cannot be suspended');
    }
    if (user.status === UserStatus.SUSPENDED) {
      throw new ConflictException('Account is already suspended');
    }
    if (user.status === UserStatus.DEACTIVATED) {
      throw new BadRequestException('Deactivated accounts cannot be suspended');
    }

    user.status = UserStatus.SUSPENDED;
    const saved = await user.save();

    await this.sessionsService.revokeAllForUser(targetId);
    return saved;
  }

  async reactivate(targetId: string): Promise<UserDocument> {
    const user = await this.findById(targetId);

    if (user.status !== UserStatus.SUSPENDED) {
      throw new BadRequestException('Only suspended accounts can be reactivated');
    }

    user.status = UserStatus.ACTIVE;
    return user.save();
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
