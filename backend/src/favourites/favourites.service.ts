import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { HotelsService } from '../hotels/hotels.service';
import { ItinerariesService } from '../itineraries/itineraries.service';
import { Favourite, FavouriteDocument, FavouriteType } from './favourite.schema';

export interface FavouriteView {
  targetType: FavouriteType;
  targetId: string;
  savedAt: Date;
  // false when the hotel was deactivated or the itinerary is no longer public
  available: boolean;
  title?: string;
  subtitle?: string;
  image?: string;
}

@Injectable()
export class FavouritesService {
  constructor(
    @InjectModel(Favourite.name) private readonly model: Model<FavouriteDocument>,
    private readonly moduleRef: ModuleRef,
  ) {}

  private objectId(id: string): Types.ObjectId {
    if (!isValidObjectId(id)) throw new BadRequestException('Invalid id');
    return new Types.ObjectId(id);
  }

  /** Only hotels that can be viewed and itineraries that are public can be saved. */
  private async summarize(type: FavouriteType, id: Types.ObjectId) {
    if (type === FavouriteType.HOTEL) {
      const hotel = await this.moduleRef
        .get(HotelsService, { strict: false })
        .detail(id);
      return { title: hotel.name, subtitle: hotel.address, image: hotel.photos?.[0]?.url };
    }
    const itinerary = await this.moduleRef
      .get(ItinerariesService, { strict: false })
      .findPublicItinerary(id.toString());
    return {
      title: itinerary.title,
      subtitle: itinerary.author?.name ? `by ${itinerary.author.name}` : undefined,
    };
  }

  async save(userId: string, type: FavouriteType, targetId: string) {
    const id = this.objectId(targetId);
    try {
      await this.summarize(type, id);
    } catch {
      throw new NotFoundException(`${type} not found`);
    }
    await this.model.updateOne(
      { userId: new Types.ObjectId(userId), targetType: type, targetId: id },
      { $setOnInsert: { userId: new Types.ObjectId(userId), targetType: type, targetId: id } },
      { upsert: true },
    );
    return { saved: true };
  }

  async remove(userId: string, type: FavouriteType, targetId: string) {
    await this.model.deleteOne({
      userId: new Types.ObjectId(userId),
      targetType: type,
      targetId: this.objectId(targetId),
    });
    return { saved: false };
  }

  async ids(userId: string) {
    const rows = await this.model
      .find({ userId: new Types.ObjectId(userId) }, { targetType: 1, targetId: 1 })
      .lean();
    const out: Record<FavouriteType, string[]> = { hotel: [], itinerary: [] };
    for (const row of rows) out[row.targetType].push(row.targetId.toString());
    return out;
  }

  async list(userId: string, type?: FavouriteType): Promise<FavouriteView[]> {
    const rows = await this.model
      .find({ userId: new Types.ObjectId(userId), ...(type ? { targetType: type } : {}) })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return Promise.all(
      rows.map(async (row) => {
        const base = {
          targetType: row.targetType,
          targetId: row.targetId.toString(),
          savedAt: (row as { createdAt?: Date }).createdAt!,
        };
        try {
          return { ...base, available: true, ...(await this.summarize(row.targetType, row.targetId)) };
        } catch {
          return { ...base, available: false };
        }
      }),
    );
  }
}
