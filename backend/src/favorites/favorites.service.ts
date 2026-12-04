import { DEFAULT_PAGE_LIMIT } from '../common/dto/pagination-query.dto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { HotelsService } from '../hotels/hotels.service';
import { ItinerariesService } from '../itineraries/itineraries.service';
import { CreateFavoriteDto } from './dto/favorite.dto';
import type { FavoriteResponseDto } from './dto/favorite.dto';
import { Favorite } from './schemas/favorite.schema';
import type {
  FavoriteDocument,
  FavoriteType,
} from './schemas/favorite.schema';

/** BON-02: a user's saved hotels and public itineraries. */
@Injectable()
export class FavoritesService {
  constructor(
    @InjectModel(Favorite.name) private readonly model: Model<Favorite>,
    private readonly hotels: HotelsService,
    private readonly itineraries: ItinerariesService,
  ) {}

  private view(f: FavoriteDocument): FavoriteResponseDto {
    return {
      id: f._id.toString(),
      type: f.type,
      targetId: f.targetId.toString(),
      createdAt: f.createdAt,
    };
  }

  /**
   * Whether the target can be favourited now: an active hotel (HotelsService.detail
   * hides inactive ones) or a public itinerary. Only "not found" means no.
   */
  private async visible(type: FavoriteType, targetId: string) {
    try {
      if (type === 'hotel') await this.hotels.detail(new Types.ObjectId(targetId));
      else await this.itineraries.findPublicItinerary(targetId);
      return true;
    } catch (e) {
      if (e instanceof NotFoundException) return false;
      throw e;
    }
  }

  /** Idempotent: saving the same target again returns the existing favourite. */
  async add(userId: string, dto: CreateFavoriteDto) {
    if (!(await this.visible(dto.type, dto.targetId)))
      throw new NotFoundException(
        dto.type === 'hotel' ? 'Hotel not found' : 'Public itinerary not found',
      );
    const filter = {
      userId: new Types.ObjectId(userId),
      type: dto.type,
      targetId: new Types.ObjectId(dto.targetId),
    };
    const doc = await this.model.findOneAndUpdate(
      filter,
      { $setOnInsert: filter },
      { upsert: true, returnDocument: 'after' },
    );
    return this.view(doc);
  }

  /** Stale entries (target gone or no longer public) are hidden, not deleted. */
  async list(userId: string, { type, page = 1, limit = DEFAULT_PAGE_LIMIT }: { type?: FavoriteType; page?: number; limit?: number } = {}) {
    const docs = await this.model
      .find({ userId: new Types.ObjectId(userId), ...(type && { type }) })
      .sort({ createdAt: -1, _id: -1 });
    // Targets can be deleted, deactivated or made private after saving.
    const live = await Promise.all(
      docs.map((d) => this.visible(d.type, d.targetId.toString())),
    );
    const visible = docs.filter((_, i) => live[i]);
    return {
      items: visible.slice((page - 1) * limit, page * limit).map((d) => this.view(d)),
      total: visible.length,
      page,
      limit,
    };
  }

  async remove(userId: string, id: string) {
    const res = await this.model.deleteOne({
      _id: new Types.ObjectId(id),
      userId: new Types.ObjectId(userId),
    });
    if (!res.deletedCount) throw new NotFoundException('Favorite not found');
  }
}
