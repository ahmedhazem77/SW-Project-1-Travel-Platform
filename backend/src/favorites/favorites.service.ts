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
      createdAt: (f as unknown as { createdAt: Date }).createdAt,
    };
  }

  private async assertTarget(type: FavoriteType, targetId: string) {
    if (type === 'hotel') {
      if (!(await this.hotels.exists(new Types.ObjectId(targetId))))
        throw new NotFoundException('Hotel not found');
    } else {
      // Throws NotFound unless the itinerary exists and is public.
      await this.itineraries.findPublicItinerary(targetId);
    }
  }

  /** Idempotent: saving the same target again returns the existing favourite. */
  async add(userId: string, dto: CreateFavoriteDto) {
    await this.assertTarget(dto.type, dto.targetId);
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

  async list(userId: string, type?: FavoriteType) {
    const docs = await this.model
      .find({ userId: new Types.ObjectId(userId), ...(type && { type }) })
      .sort({ createdAt: -1, _id: -1 });
    return docs.map((d) => this.view(d));
  }

  async remove(userId: string, id: string) {
    const res = await this.model.deleteOne({
      _id: new Types.ObjectId(id),
      userId: new Types.ObjectId(userId),
    });
    if (!res.deletedCount) throw new NotFoundException('Favorite not found');
  }
}
