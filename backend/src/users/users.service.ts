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

const SALT_ROUNDS = 10;
const MAX_FAILED_ATTEMPTS = 5; // ACC-05
const LOCK_MINUTES = 15; // ACC-05
const PAGE_SIZE = 10; // GEN-05

interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role?: Role;
  mustChangePassword?: boolean; // true for admin-created moderators (ACC-13)
  termsAcceptedAt?: Date; // set on self-registration (ACC-01)
}

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  // ---------- Creation & lookup ----------

  // Used by registration (ACC-01), moderator creation (ACC-13) and the admin seed (ACC-18)
  async create(input: CreateUserInput): Promise<UserDocument> {
    const email = input.email.toLowerCase().trim();

    if (await this.userModel.exists({ email })) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);

    try {
      return await this.userModel.create({
        name: input.name,
        email,
        passwordHash,
        role: input.role ?? Role.TRAVELER,
        mustChangePassword: input.mustChangePassword ?? false,
        termsAcceptedAt: input.termsAcceptedAt,
      });
    } catch (err) {
      // Two simultaneous registrations can both pass the check above;
      // the unique index then rejects the second one (duplicate key)
      if ((err as { code?: number }).code === 11000) {
        throw new ConflictException('Email is already registered');
      }
      throw err;
    }
  }

  // passwordHash is excluded by default; pass true only for login / password checks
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

  // ---------- Profile & password (ACC-08, ACC-09) ----------

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<UserDocument> {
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
  ): Promise<void> {
    const user = await this.findById(userId, true);

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) throw new BadRequestException('Current password is incorrect');

    user.passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    user.mustChangePassword = false;
    await user.save();
  }

  // Admin reset (ACC-07a): user must choose a new password at next login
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
    return user.save();
  }

  // ---------- Login lockout (ACC-05) ----------

  isLocked(user: UserDocument): boolean {
    return !!user.lockedUntil && user.lockedUntil > new Date();
  }

  async registerFailedLogin(user: UserDocument): Promise<void> {
    // An expired lock starts a fresh count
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

  // ---------- Admin: account list & status (ACC-14, ACC-15, ACC-16) ----------

  async findAll(query: QueryUsersDto) {
    const page = Math.max(query.page ?? 1, 1);
    const filter: Record<string, unknown> = {};

    if (query.role) filter.role = query.role;
    if (query.status) filter.status = query.status;

    if (query.search) {
      const pattern = new RegExp(this.escapeRegex(query.search.trim()), 'i');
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
    return user.save();
  }

  async reactivate(targetId: string): Promise<UserDocument> {
    const user = await this.findById(targetId);

    if (user.status !== UserStatus.SUSPENDED) {
      throw new BadRequestException('Only suspended accounts can be reactivated');
    }

    user.status = UserStatus.ACTIVE;
    return user.save();
  }

    // Batch lookup: only id and name, one query for many users
  async findNamesByIds(ids: string[]): Promise<Map<string, string>> {
    const valid = ids.filter((id) => isValidObjectId(id));
    const rows = await this.userModel
      .find({ _id: { $in: valid } })
      .select('name')
      .lean()
      .exec();
    return new Map(rows.map((row) => [String(row._id), row.name]));
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

    // ---------- Self-deactivation (ACC-12) & cleanup ----------

  async deactivateSelf(userId: string): Promise<void> {
    const user = await this.findById(userId);

    if (await this.hasUpcomingConfirmedBookings(user.id)) {
      throw new ConflictException(
        'You have upcoming confirmed bookings. Cancel them or wait until they are completed first.',
      );
    }

    user.status = UserStatus.DEACTIVATED;
    user.deactivatedAt = new Date();
    await user.save();
  }

  // TODO: replace with real checks once Members 2 and 3 expose
  // "upcoming confirmed bookings for user" methods
  private hasUpcomingConfirmedBookings(_userId: string): Promise<boolean> {
    return Promise.resolve(false);
  }

  // Used only to roll back a half-finished moderator creation
  async deleteById(id: string): Promise<void> {
    await this.userModel.deleteOne({ _id: id }).exec();
  }
}