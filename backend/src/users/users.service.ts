import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import * as bcrypt from 'bcryptjs';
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

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role?: Role;
  mustChangePassword?: boolean;
  termsAcceptedAt?: Date;
  // Present only for self-registration: creates the user unverified (ACC-02)
  emailVerification?: { tokenHash: string; expiresAt: Date };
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
      ...(input.emailVerification && {
        emailVerified: false,
        emailVerificationTokenHash: input.emailVerification.tokenHash,
        emailVerificationExpiresAt: input.emailVerification.expiresAt,
      }),
    });
  }

  /** Single-use: the atomic update consumes the token (ACC-02). */
  async verifyEmail(tokenHash: string): Promise<UserDocument> {
    const user = await this.userModel
      .findOneAndUpdate(
        {
          emailVerificationTokenHash: tokenHash,
          emailVerificationExpiresAt: { $gt: new Date() },
        },
        {
          $set: { emailVerified: true },
          $unset: {
            emailVerificationTokenHash: '',
            emailVerificationExpiresAt: '',
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!user) {
      throw new BadRequestException('Invalid or expired verification link');
    }
    return user;
  }

  /**
   * Stores a reset token for an active account and returns it; null if there is
   * no such account or the previous token is too recent (cooldown). Otherwise
   * overwrites any older token (ACC-07). A token is "recent" when its expiry is
   * after `cooldownCeiling` (expiry = issue time + TTL).
   */
  async setPasswordResetToken(
    email: string,
    tokenHash: string,
    expiresAt: Date,
    cooldownCeiling: Date,
  ): Promise<UserDocument | null> {
    return this.userModel
      .findOneAndUpdate(
        {
          email: email.toLowerCase().trim(),
          status: UserStatus.ACTIVE,
          $or: [
            { passwordResetExpiresAt: { $exists: false } },
            { passwordResetExpiresAt: { $lte: cooldownCeiling } },
          ],
        },
        {
          $set: {
            passwordResetTokenHash: tokenHash,
            passwordResetExpiresAt: expiresAt,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
  }

  /** Single-use: the atomic update consumes the token, then all sessions are revoked (ACC-07). */
  async resetPassword(tokenHash: string, newPassword: string): Promise<void> {
    const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    const user = await this.userModel
      .findOneAndUpdate(
        {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: { $gt: new Date() },
          status: UserStatus.ACTIVE,
        },
        {
          // The emailed token proves control of the address, so it also verifies it.
          $set: {
            passwordHash,
            mustChangePassword: false,
            failedLoginAttempts: 0,
            lockedUntil: null,
            emailVerified: true,
          },
          $unset: {
            passwordResetTokenHash: '',
            passwordResetExpiresAt: '',
            emailVerificationTokenHash: '',
            emailVerificationExpiresAt: '',
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!user) {
      throw new BadRequestException('Invalid or expired reset token');
    }
    await this.sessionsService.revokeAllForUser(user.id);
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

  async findById(id: string, withPassword = false): Promise<UserDocument> {
    if (!isValidObjectId(id)) throw new NotFoundException('User not found');

    const query = this.userModel.findById(id);
    if (withPassword) query.select('+passwordHash');
    const user = await query.exec();

    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /** Display names of the given non-deactivated users in one query, keyed by id. */
  async findActiveNamesByIds(ids: string[]): Promise<Map<string, string>> {
    const valid = ids.filter((id) => isValidObjectId(id));
    if (!valid.length) return new Map();
    const users = await this.userModel
      .find({ _id: { $in: valid }, status: { $ne: UserStatus.DEACTIVATED } })
      .select('name')
      .lean()
      .exec();
    return new Map(users.map((u) => [String(u._id), u.name]));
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
    await this.clearPasswordResetToken(userId);

    await this.sessionsService.revokeAllForUser(userId, currentSessionId);
  }

  // A pending emailed reset token must not outlive a password change.
  private async clearPasswordResetToken(userId: string): Promise<void> {
    await this.userModel
      .updateOne(
        { _id: userId },
        { $unset: { passwordResetTokenHash: '', passwordResetExpiresAt: '' } },
      )
      .exec();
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
    await this.clearPasswordResetToken(targetId);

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
    await this.clearPasswordResetToken(targetId);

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
