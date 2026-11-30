import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import { MediaAsset } from '../schemas/media-asset.schema';

/** Who is asking. Role names are Member 1's; only 'admin' gets extra access. */
export interface MediaActor {
  userId: Types.ObjectId;
  role: string;
}

/** Trusted metadata of a stored image. */
export interface ResolvedMedia {
  id: string;
  url: string;
  mime: string;
  bytes: number;
}

const ADMIN_ROLE = 'admin';
const OBJECT_ID = /^[a-f\d]{24}$/i;

type AssetRow = Pick<MediaAsset, 'ownerId' | 'url' | 'mimeType' | 'size'> & { _id: Types.ObjectId };

/**
 * Read-only lookup of images that MediaService validated and stored, for other
 * modules (Member 3 binds it to HOTEL_MEDIA). Does not filter by file type:
 * callers apply their own type and size rules.
 */
@Injectable()
export class MediaLookupService {
  constructor(@InjectModel(MediaAsset.name) private readonly assets: Model<MediaAsset>) {}

  /**
   * One result per id, in the same order. Throws 400 if any id is malformed,
   * unknown, deleted, or (unless the actor is an admin) not uploaded by the
   * actor. Records stored without an owner resolve for admins only.
   * Uses a single find query.
   */
  async resolveOwned(ids: readonly string[], actor: MediaActor): Promise<readonly ResolvedMedia[]> {
    if (!Array.isArray(ids)) throw new BadRequestException('Photo ids must be an array');
    const malformed = ids.filter((id) => typeof id !== 'string' || !OBJECT_ID.test(id));
    if (malformed.length) {
      throw new BadRequestException(`Invalid photo id(s): ${malformed.map(String).join(', ')}`);
    }
    if (!ids.length) return [];

    const isAdmin = actor?.role === ADMIN_ROLE;
    const userId = actor?.userId;
    if (!isAdmin && !(userId instanceof Types.ObjectId)) {
      throw new BadRequestException('A valid actor is required to resolve photos');
    }

    const unique = [...new Set(ids.map((id) => id.toLowerCase()))];
    const rows = await this.assets
      .find(
        { _id: { $in: unique.map((id) => new Types.ObjectId(id)) }, deletedAt: null },
        { ownerId: 1, url: 1, mimeType: 1, size: 1 },
      )
      .lean<AssetRow[]>();
    const byId = new Map(rows.map((r) => [r._id.toString(), r]));

    // Same message for unknown, deleted and someone else's: no existence leak.
    const rejected = ids.filter((id) => {
      const row = byId.get(id.toLowerCase());
      return !row || (!isAdmin && !row.ownerId?.equals(userId));
    });
    if (rejected.length) {
      throw new BadRequestException(`Photo(s) not found or not yours: ${rejected.join(', ')}`);
    }

    return ids.map((id) => {
      const row = byId.get(id.toLowerCase())!;
      return { id: row._id.toString(), url: row.url, mime: row.mimeType, bytes: row.size };
    });
  }
}
