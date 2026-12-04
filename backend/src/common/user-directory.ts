import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiProperty } from '@nestjs/swagger';
import type { Connection } from 'mongoose';
import { Types } from 'mongoose';
import type { User } from '../users/user.schema';

/**
 * The ONLY place Member 6's code reads Member 1's users (src/users/user.schema.ts).
 *
 * Reads the raw `users` collection (Mongoose's default name for the 'User'
 * model) with a projection, so only the public fields below can ever leave the
 * database: never email, passwordHash or anything else. A raw read avoids
 * registering a second 'User' model next to Member 1's.
 * Field names are checked against the User schema at compile time.
 */
export const USER_MODEL_NAME = 'User';
export const USER_COLLECTION = 'users';

export const USER_FIELDS = {
  displayName: 'name',
  status: 'status',
  createdAt: 'createdAt', // added by the schema's `timestamps: true`
} as const satisfies Record<string, keyof User | 'createdAt'>;

/** Public author info. Safe to return to anyone. */
export class PublicAuthorDto {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  id: string;

  @ApiProperty({ example: 'Sara Ahmed', nullable: true, type: String })
  displayName: string | null;

  /** The user model has no avatar yet, so this is always null. */
  @ApiProperty({ example: null, nullable: true, type: String })
  avatarUrl: string | null;

  @ApiProperty({ example: '2026-09-01T10:00:00.000Z', nullable: true, type: Date })
  memberSince: Date | null;
}

/** Internal only: includes account status, which is not exposed publicly. */
export interface UserSummary extends PublicAuthorDto {
  status: string | null;
}

type RawUser = Record<string, unknown> & { _id: Types.ObjectId };

const PROJECTION = Object.fromEntries(Object.values(USER_FIELDS).map((f) => [f, 1]));

function toSummary(raw: RawUser): UserSummary {
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const created = raw[USER_FIELDS.createdAt];
  return {
    id: raw._id.toString(),
    displayName: str(raw[USER_FIELDS.displayName]),
    avatarUrl: null,
    memberSince: created instanceof Date ? created : null,
    status: str(raw[USER_FIELDS.status]),
  };
}

/** Fallback in lists when an author's user document no longer exists: id only. */
export function unknownAuthor(id: Types.ObjectId | string): PublicAuthorDto {
  return { id: id.toString(), displayName: null, avatarUrl: null, memberSince: null };
}

export function toPublicAuthor({ status: _status, ...author }: UserSummary): PublicAuthorDto {
  return author;
}

@Injectable()
export class UserDirectoryService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async findOne(id: Types.ObjectId): Promise<UserSummary | null> {
    const raw = await this.connection
      .collection<RawUser>(USER_COLLECTION)
      .findOne({ _id: id }, { projection: PROJECTION });
    return raw ? toSummary(raw) : null;
  }

  /** Ids of active users whose display name matches (regex built from escaped text). */
  async findIdsByName(matcher: RegExp, limit = 500): Promise<Types.ObjectId[]> {
    const raws = await this.connection
      .collection<RawUser>(USER_COLLECTION)
      .find({ [USER_FIELDS.displayName]: { $regex: matcher }, [USER_FIELDS.status]: { $ne: 'deactivated' } }, { projection: { _id: 1 } })
      .limit(limit)
      .toArray();
    return raws.map((r) => r._id);
  }

  /** One query for many users (avoids one lookup per post). Keyed by id string. */
  async findMany(ids: Types.ObjectId[]): Promise<Map<string, UserSummary>> {
    const unique = [...new Map(ids.map((id) => [id.toString(), id])).values()];
    if (!unique.length) return new Map();
    const raws = await this.connection
      .collection<RawUser>(USER_COLLECTION)
      .find({ _id: { $in: unique } }, { projection: PROJECTION })
      .toArray();
    return new Map(raws.map((r) => [r._id.toString(), toSummary(r)]));
  }
}
