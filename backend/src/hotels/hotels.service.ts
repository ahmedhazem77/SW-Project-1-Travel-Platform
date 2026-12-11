import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { InventoryTransactionService } from '../hotel-bookings/inventory-transaction.service';
import { HotelDependencies } from './hotel-dependencies';
import type { Actor } from './hotel-dependencies';
import {
  CreateHotelDto,
  UpdateHotelDto,
  HotelPoliciesDto,
  validateInput,
} from './dto/hotel.dto';
import { integer, invalid, localDateAt, refundTier } from './hotel-rules';
import type { HotelRecord } from './schemas/hotel.schema';
import { RoomsService } from '../rooms/rooms.service';
import { platformCurrency } from '../flights/flight-rules';
import { DEFAULT_PAGE_LIMIT } from '../common/dto/pagination-query.dto';
export function hotelView(h: HotelRecord) {
  return {
    id: h._id.toString(),
    name: h.name,
    address: h.address,
    description: h.description,
    cityId: h.cityId.toString(),
    countryId: h.countryId.toString(),
    photos: h.photos,
    starClass: h.starClass,
    amenities: h.amenities,
    timeZone: h.timeZone,
    currency: h.currency,
    active: h.active,
    checkInTime: h.checkInTime,
    checkOutTime: h.checkOutTime,
    tiers: h.tiers,
    policyVersion: h.policyVersion,
  };
}
const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class HotelsService {
  constructor(
    private readonly tx: InventoryTransactionService,
    private readonly deps: HotelDependencies,
    private readonly rooms: RoomsService,
  ) {}
  private async profile(actor: Actor, input: CreateHotelDto | UpdateHotelDto) {
    if (input.timeZone !== undefined)
      localDateAt(this.tx.clock.now(), input.timeZone);
    if (input.tiers) refundTier(input.tiers, 0);
    const { photoIds, ...values } = input;
    if (photoIds === undefined) return values;
    const photos = photoIds.length
      ? await this.deps.photos(photoIds, actor)
      : [];
    if (
      photos.length !== photoIds.length ||
      photos.some(
        (p, i) =>
          p.id !== photoIds[i] ||
          !['image/jpeg', 'image/png'].includes(p.mime) ||
          !Number.isSafeInteger(p.bytes) ||
          p.bytes <= 0 ||
          p.bytes > 5 * 1024 * 1024,
      )
    )
      invalid('Invalid validated hotel photos');
    return { ...values, photos: photos.map(({ id, url }) => ({ id, url })) };
  }
  async create(actor: Actor, value: CreateHotelDto) {
    if (actor.role !== 'admin') throw new ForbiddenException('Admin required');
    const input = validateInput(CreateHotelDto, value);
    await this.deps.destination(
      new Types.ObjectId(input.cityId),
      new Types.ObjectId(input.countryId),
    );
    const currency = platformCurrency(),
      c = await this.deps.currency(currency);
    if (c.code !== currency || integer(c.minorUnitDigits) > 3)
      invalid('Invalid currency metadata');
    return hotelView(
      await this.tx.hotels.create({
        ...(await this.profile(actor, input)),
        currency,
      }),
    );
  }
  async update(actor: Actor, id: Types.ObjectId, value: UpdateHotelDto) {
    await this.deps.assertModerator(actor, id);
    const input = validateInput(UpdateHotelDto, value);
    const profile = await this.profile(actor, input);
    const before =
      input.cityId || input.countryId
        ? await this.tx.hotels
            .findById(id)
            .lean()
            .orFail(new NotFoundException('Hotel not found'))
        : null;
    if (before)
      await this.deps.destination(
        new Types.ObjectId(input.cityId ?? before.cityId),
        new Types.ObjectId(input.countryId ?? before.countryId),
      );
    return this.tx.run(id, [], async (session) => {
      const h = await this.tx.hotels
        .findById(id)
        .session(session)
        .orFail(new NotFoundException('Hotel not found'));
      if (
        before &&
        (!h.cityId.equals(before.cityId) ||
          !h.countryId.equals(before.countryId))
      )
        throw new ConflictException(
          'Destination changed during validation; retry',
        );
      Object.assign(h, profile);
      if (input.tiers || input.checkInTime || input.checkOutTime)
        h.policyVersion++;
      await h.save({ session });
      return hotelView(h);
    });
  }
  async setPolicies(actor: Actor, id: Types.ObjectId, value: HotelPoliciesDto) {
    const input = validateInput(HotelPoliciesDto, value);
    return this.update(actor, id, input);
  }
  async setProviderState(
    actor: Actor,
    id: Types.ObjectId,
    active: boolean,
  ): Promise<void> {
    if (actor.role !== 'admin') throw new ForbiddenException('Admin required');
    if (typeof active !== 'boolean') invalid('Invalid provider state');
    await this.tx.run(id, [], async (session) => {
      await this.tx.hotels.updateOne({ _id: id }, { active }, { session });
    });
  }
  /** Admin picker: hotels by name (active or not), at most 50. */
  async listNames(q?: string): Promise<{ id: string; name: string; active: boolean }[]> {
    const rows = await this.tx.hotels
      .find(q ? { name: new RegExp(escapeRegex(q), 'i') } : {}, { name: 1, active: 1 })
      .sort({ name: 1 })
      .limit(50)
      .lean();
    return rows.map((r) => ({ id: r._id.toString(), name: r.name, active: r.active }));
  }
  /** Whether a hotel record exists, active or not. Used by reviews. */
  async exists(id: Types.ObjectId): Promise<boolean> {
    return !!(await this.tx.hotels.exists({ _id: id }));
  }
  async detail(
    id: Types.ObjectId,
    dates: { start?: string; end?: string } = {},
  ) {
    if ((dates.start === undefined) !== (dates.end === undefined))
      invalid('Both stay dates are required');
    const h = await this.tx.hotels
      .findById(id)
      .lean()
      .orFail(new NotFoundException('Hotel not found'));
    if (!h.active) throw new NotFoundException('Hotel not found');
    const summary = (await this.deps.summaries([id])).get(id.toString())!;
    const reviews = await this.deps.reviewList(id, 1, DEFAULT_PAGE_LIMIT);
    const rooms =
      dates.start !== undefined && dates.end !== undefined
        ? await this.rooms.available(id, { start: dates.start, end: dates.end })
        : undefined;
    return { ...hotelView(h), rating: summary, reviews, rooms: rooms?.slice(0, DEFAULT_PAGE_LIMIT), roomsTotal: rooms?.length };
  }
}
