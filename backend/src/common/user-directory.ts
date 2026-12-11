import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiProperty } from '@nestjs/swagger';
import type { Connection } from 'mongoose';
import { Types } from 'mongoose';
import { UserStatus } from '../enums/user-status.enum';

/**
 * The ONLY place Member 6's code reads Member 1's users.
 *
 * Member 1's User model doesn't exist yet. This reads the raw `users` collection
 * (Mongoose's default collection name for a model called 'User') with a
 * projection, so only the public fields below can ever leave the database:
 * never email, passwordHash or anything else.
 *
 * We read the collection directly instead of registering a 'User' model here,
 * because registering the same model name twice would clash with Member 1's.
 *
 * TODO: confirm field names with Member 1. Renaming is a change to USER_FIELDS only.
 */
export const USER_MODEL_NAME = 'User';
/**
 * TODO: confirm the collection name 'users' with Member 1. It is Mongoose's default
 * for a model named 'User'; if Member 1 sets a custom `collection` option in their
 * schema, change it here or author lookups will silently return no users.
 */
export const USER_COLLECTION = 'users';

export const USER_FIELDS = {
  displayName: 'name', // TODO: confirm with Member 1
  avatarUrl: 'avatarUrl', // TODO: confirm with Member 1
  status: 'status', // TODO: confirm with Member 1 (and its values, e.g. 'active' | 'suspended')
  createdAt: 'createdAt',
} as const;

/** Public author info. Safe to return to anyone. */
export class PublicAuthorDto {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  id: string;

  @ApiProperty({ example: 'Sara Ahmed', nullable: true, type: String })
  displayName: string | null;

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
    avatarUrl: str(raw[USER_FIELDS.avatarUrl]),
    memberSince: created instanceof Date ? created : null,
    status: str(raw[USER_FIELDS.status]),
  };
}

/** Used when no user document exists yet (Member 1 not merged): id only. */
export function unknownAuthor(id: Types.ObjectId | string): PublicAuthorDto {
  return { id: id.toString(), displayName: null, avatarUrl: null, memberSince: null };
}

export function toPublicAuthor({ status: _status, ...author }: UserSummary): PublicAuthorDto {
  return author;
}

/** ACC-12: retain the contribution, but not the deactivated account's public name. */
export function toContributionAuthor(user: UserSummary): PublicAuthorDto {
  return user.status === UserStatus.DEACTIVATED
    ? { ...unknownAuthor(user.id), displayName: 'Deleted user' }
    : toPublicAuthor(user);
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

  async deactivatedIds(): Promise<Types.ObjectId[]> {
    const rows = await this.connection.collection<RawUser>(USER_COLLECTION)
      .find({ [USER_FIELDS.status]: UserStatus.DEACTIVATED }, { projection: { _id: 1 } })
      .toArray();
    return rows.map((row) => row._id);
  }

  async matchingAuthorIds(name: RegExp): Promise<Types.ObjectId[]> {
    const rows = await this.connection.collection<RawUser>(USER_COLLECTION)
      .find({ [USER_FIELDS.displayName]: name, [USER_FIELDS.status]: { $ne: UserStatus.DEACTIVATED } },
        { projection: { _id: 1 } }).toArray();
    return rows.map((row) => row._id);
  }

  async isDeactivated(id: Types.ObjectId): Promise<boolean> {
    return (await this.findOne(id))?.status === UserStatus.DEACTIVATED;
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
