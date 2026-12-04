import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { Role } from '../enums/role.enum';
import { UserStatus } from '../enums/user-status.enum';

export type UserDocument = HydratedDocument<User>;

@Schema({
  timestamps: true,
  toJSON: {
    transform: (_doc, ret: Record<string, unknown>) => {
      delete ret.passwordHash;
      delete ret.emailVerificationTokenHash;
      delete ret.emailVerificationExpiresAt;
      delete ret.passwordResetTokenHash;
      delete ret.passwordResetExpiresAt;
      delete ret.__v;
      return ret;
    },
  },
})
export class User {
  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  })
  email: string;

  // Salted bcrypt hash only (GEN-13). Hidden from queries by default,
  // so login and password checks must use .select('+passwordHash').
  @Prop({ type: String, required: true, select: false })
  passwordHash: string;

  @Prop({ type: String, enum: Object.values(Role), default: Role.TRAVELER })
  role: Role;

  @Prop({
    type: String,
    enum: Object.values(UserStatus),
    default: UserStatus.ACTIVE,
  })
  status: UserStatus;

  @Prop({ type: String, trim: true })
  phone?: string;

  // Must be a supported currency (checked in UsersService, ACC-09)
  @Prop({ type: String, uppercase: true, trim: true, default: 'USD' })
  preferredCurrency: string;

  // Login lockout (ACC-05): 5 consecutive failures -> locked for 15 minutes
  @Prop({ type: Number, default: 0 })
  failedLoginAttempts: number;

  @Prop({ type: Date, default: null })
  lockedUntil: Date | null;

  // True for admin-created moderators (ACC-13) and admin password resets (ACC-07a)
  @Prop({ type: Boolean, default: false })
  mustChangePassword: boolean;

  // Terms and privacy consent (ACC-01); absent for seeded admins and admin-created moderators
  @Prop({ type: Date })
  termsAcceptedAt?: Date;

  // Email verification (ACC-02). Defaults to true so existing, seeded, admin- and
  // moderator-created users stay verified; only self-registration sets false.
  @Prop({ type: Boolean, default: true })
  emailVerified: boolean;

  // SHA-256 of the emailed random token; the raw token is never stored.
  @Prop({ type: String, select: false })
  emailVerificationTokenHash?: string;

  @Prop({ type: Date, select: false })
  emailVerificationExpiresAt?: Date;

  // Password reset (ACC-07): SHA-256 of the emailed token; a newer request overwrites it.
  @Prop({ type: String, select: false })
  passwordResetTokenHash?: string;

  @Prop({ type: Date, select: false })
  passwordResetExpiresAt?: Date;

  // Set when the user deactivates their own account (ACC-12)
  @Prop({ type: Date })
  deactivatedAt?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.index({ role: 1, status: 1 });
