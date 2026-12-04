import { createHash, randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Types } from 'mongoose';
import { refundStatusOf } from '../refunds/refund-status';
import { InventoryTransactionService } from './inventory-transaction.service';
import { HotelDependencies } from '../hotels/hotel-dependencies';
import type { Actor } from '../hotels/hotel-dependencies';
import { requireOwnerOrAdmin } from '../hotels/hotel-access.guard';
import { validateInput } from '../hotels/dto/hotel.dto';
import {
  invalid,
  localDateAt,
  stayNights,
  stayTotal,
  validateGuests,
} from '../hotels/hotel-rules';
import {
  CreateBookingDto,
  OwnerBookingListDto,
  HotelReservationListDto,
} from './dto/booking.dto';
import type { BookingGroup } from './dto/booking.dto';
import type { BookingStatus } from '../hotels/hotel.types';
import type { RefundStatus } from '../refunds/schemas/refund.schema';
import { bookingView, moderatorView, ownerView } from './booking-view';
import type { BookingView, ModeratorBookingView, OwnerBookingView } from './booking-view';
import { BookingLifecycleService } from './booking-lifecycle.service';
import { isBookable } from '../rooms/room-availability';
import { assertEmailVerified } from '../auth/guards/verified-user.guard';
@Injectable()
export class HotelBookingsService {
  constructor(
    private readonly tx: InventoryTransactionService,
    private readonly deps: HotelDependencies,
    private readonly lifecycle: BookingLifecycleService,
    private readonly moduleRef: ModuleRef,
  ) {}
  async get(
    actor: Actor,
    id: Types.ObjectId,
  ): Promise<(OwnerBookingView | ModeratorBookingView) & { refundStatus?: RefundStatus }> {
    let b = await this.tx.bookings
      .findById(id)
      .lean()
      .orFail(new NotFoundException('Reservation not found'));
    if (actor.role === 'hotel_moderator')
      await this.deps.assertModerator(actor, b.hotelId);
    else requireOwnerOrAdmin(actor, b.ownerId);
    await this.lifecycle.reconcileHotel(b.hotelId);
    b = await this.tx.bookings.findById(id).lean().orFail();
    const refundStatus = await refundStatusOf(this.moduleRef, 'hotel', id.toString());
    const view = { ...bookingView(b), refundStatus };
    return actor.role === 'hotel_moderator' ? moderatorView(view) : ownerView(view);
  }
  async listOwner(
    actor: Actor,
    input: {
      page: number;
      limit: number;
      status?: BookingStatus;
      group?: BookingGroup;
    },
  ) {
    const q = validateInput(OwnerBookingListDto, input);
    const hotelIds = await this.tx.bookings.distinct('hotelId', {
      ownerId: actor.userId,
    });
    for (const id of hotelIds) await this.lifecycle.reconcileHotel(id);
    const rows = await this.tx.bookings
      .find({
        ownerId: actor.userId,
        ...(q.status ? { status: q.status } : {}),
      })
      .sort({ checkIn: -1, _id: 1 })
      .lean();
    const group = (status: BookingStatus): BookingGroup =>
      status === 'cancelled'
        ? 'cancelled'
        : status === 'completed' || status === 'expired'
          ? 'past'
          : 'upcoming';
    const groupCounts = { upcoming: 0, past: 0, cancelled: 0 };
    for (const b of rows) groupCounts[group(b.status)]++;
    const filtered = rows.filter(
        (b) => !q.group || group(b.status) === q.group,
      ),
      groups: Record<BookingGroup, OwnerBookingView[]> = {
        upcoming: [],
        past: [],
        cancelled: [],
      };
    for (const b of filtered.slice((q.page - 1) * q.limit, q.page * q.limit))
      groups[group(b.status)].push(ownerView(bookingView(b)));
    return {
      groups,
      total: filtered.length,
      groupCounts,
      page: q.page,
      limit: q.limit,
    };
  }

  /**
   * BON-01 (admin analytics): bookings confirmed in [from, to], grouped by
   * hotel and currency. Cancelled and completed bookings stay in: they were
   * confirmed. Bookings confirmed before confirmedAt existed are dated by
   * updatedAt (then createdAt). Read-only.
   */
  async revenueByHotel(from: Date, to: Date) {
    const rows = await this.tx.bookings.aggregate<{
      _id: { providerId: Types.ObjectId; currency: string };
      bookings: number;
      grossMinor: number;
      bookingIds: Types.ObjectId[];
    }>([
      {
        $match: {
          status: { $in: ['confirmed', 'completed', 'cancelled'] },
        },
      },
      { $addFields: { confirmedOn: { $ifNull: ['$confirmedAt', '$updatedAt', '$createdAt'] } } },
      { $match: { confirmedOn: { $gte: from, $lte: to } } },
      {
        $group: {
          _id: { providerId: '$hotelId', currency: '$currency' },
          bookings: { $sum: 1 },
          grossMinor: { $sum: '$total' },
          bookingIds: { $push: '$_id' },
        },
      },
      { $sort: { '_id.providerId': 1, '_id.currency': 1 } },
    ]);
    return rows.map((r) => ({
      providerId: r._id.providerId.toString(),
      currency: r._id.currency,
      bookings: r.bookings,
      grossMinor: r.grossMinor,
      bookingIds: r.bookingIds.map(String),
    }));
  }

  /** ACC-17: every hotel booking for admins, newest first, optionally by status and creation dates. */
  async listForAdmin(opts: { status?: string; from?: string; to?: string; page?: number; limit?: number }) {
    const statuses = ['pending', 'confirmed', 'expired', 'cancelled', 'completed'];
    if (opts.status && !statuses.includes(opts.status)) {
      invalid(`status must be one of ${statuses.join(', ')}`);
    }
    const page = opts.page ?? 1;
    const limit = opts.limit ?? 10;
    const createdAt: Record<string, Date> = {};
    if (opts.from) createdAt.$gte = new Date(opts.from);
    if (opts.to) createdAt.$lte = new Date(opts.to);
    if (Object.values(createdAt).some((d) => Number.isNaN(d.getTime()))) invalid('from and to must be valid dates');
    const where = { ...(opts.status ? { status: opts.status as BookingStatus } : {}), ...(Object.keys(createdAt).length ? { createdAt } : {}) };
    const [rows, total] = await Promise.all([
      this.tx.bookings.find(where).sort({ createdAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      this.tx.bookings.countDocuments(where),
    ]);
    return { items: rows.map(bookingView), total, page, limit };
  }
  /**
   * ACC-12 (Member 1's account deactivation): true when the user has a confirmed
   * stay that has not ended yet, so a stay in progress counts too. Checkout (exclusive)
   * is compared with today in the hotel's own time zone, as the lifecycle does.
   */
  async hasUpcomingConfirmedBookings(ownerId: Types.ObjectId | string): Promise<boolean> {
    const now = this.tx.clock.now();
    const rows = await this.tx.bookings
      .find({ ownerId: new Types.ObjectId(ownerId), status: 'confirmed' })
      .select({ checkOut: 1, 'terms.timeZone': 1 })
      .lean();
    return rows.some((b) => b.checkOut > localDateAt(now, b.terms.timeZone));
  }
  async listHotel(
    actor: Actor,
    hotelId: Types.ObjectId,
    input: { page: number; limit: number; status?: BookingStatus },
  ) {
    if (actor.role !== 'admin') await this.deps.assertModerator(actor, hotelId);
    const q = validateInput(HotelReservationListDto, input);
    await this.lifecycle.reconcileHotel(hotelId);
    const where = { hotelId, ...(q.status ? { status: q.status } : {}) };
    const total = await this.tx.bookings.countDocuments(where),
      rows = await this.tx.bookings
        .find(where)
        .sort({ checkIn: -1, _id: 1 })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .lean();
    const names = await this.deps.guestNames([
      ...new Map(rows.map((b) => [b.ownerId.toString(), b.ownerId])).values(),
    ]);
    return {
      items: rows.map((b) => ({
        ...moderatorView(bookingView(b)),
        guestName: names.get(b.ownerId.toString())!,
      })),
      total,
      page: q.page,
      limit: q.limit,
    };
  }
  async create(
    actor: Actor,
    value: CreateBookingDto,
    suppliedKey?: string,
  ): Promise<OwnerBookingView> {
    if (actor.role !== 'traveler')
      throw new ForbiddenException('Traveler account required');
    assertEmailVerified(actor);
    // without a header the server picks the key: the request is then never a replay
    const key = suppliedKey === undefined ? randomUUID() : suppliedKey;
    if (typeof key !== 'string' || !key.trim() || key.length > 128)
      invalid('Idempotency-Key must be 1 to 128 characters');
    const input = validateInput(CreateBookingDto, value);
    input.hotelId = new Types.ObjectId(input.hotelId).toHexString();
    input.rooms = input.rooms.map((r) => ({
      ...r,
      roomId: new Types.ObjectId(r.roomId).toHexString(),
    }));
    if (new Set(input.rooms.map((r) => r.roomId)).size !== input.rooms.length)
      invalid('Duplicate room IDs');
    const normalized = {
      ...input,
      rooms: input.rooms
        .map((r) => ({
          ...r,
          childrenAges: [...r.childrenAges].sort((a, b) => a - b),
        }))
        .sort((a, b) => a.roomId.localeCompare(b.roomId)),
    };
    const hash = createHash('sha256')
      .update(JSON.stringify(normalized))
      .digest('hex');
    const existing = async () => {
      const b = await this.tx.bookings
        .findOne({ ownerId: actor.userId, idempotencyKey: key })
        .lean();
      if (!b) return null;
      if (b.requestHash !== hash)
        throw new ConflictException(
          'Idempotency key already used for another request',
        );
      return bookingView(b);
    };
    const previous = await existing();
    if (previous) return (await this.get(actor, new Types.ObjectId(previous.id))) as OwnerBookingView; // actor is the owner
    const hotelId = new Types.ObjectId(input.hotelId),
      roomIds = input.rooms.map((r) => new Types.ObjectId(r.roomId)),
      bookingId = new Types.ObjectId();
    const nights = stayNights(input.checkIn, input.checkOut);
    await this.lifecycle.reconcileHotel(hotelId);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.tx.run(hotelId, roomIds, async (session, now) => {
          const h = await this.tx.hotels
            .findById(hotelId)
            .session(session)
            .orFail();
          if (!h.active) throw new ConflictException('Hotel is inactive');
          if (input.checkIn < localDateAt(now, h.timeZone))
            invalid('Check-in cannot be in the past');
          const records = await this.tx.rooms
            .find({ _id: { $in: roomIds }, hotelId })
            .session(session)
            .lean();
          if (
            records.length !== roomIds.length ||
            records.some((r) => !r.active)
          )
            throw new ConflictException('Selected room is unavailable');
          const ranges = await this.tx.availability
            .find({ roomId: { $in: roomIds } })
            .session(session)
            .lean();
          for (const room of records)
            for (const night of nights) {
              if (!isBookable(ranges, room._id.toString(), night))
                throw new ConflictException(
                  'Room is not available for the entire stay',
                );
            }
          const snapshots = normalized.rooms.map((r) => {
            const actual = records.find((v) => v._id.toString() === r.roomId)!;
            return {
              roomId: r.roomId,
              roomNumber: actual.roomNumber,
              type: actual.type,
              beds: actual.beds,
              occupancy: actual.occupancy,
              nightlyPrice: actual.nightlyPrice,
              adults: r.adults,
              childrenAges: r.childrenAges,
            };
          });
          validateGuests(
            snapshots.map((r) => ({
              capacity: r.occupancy,
              adults: r.adults,
              childrenAges: r.childrenAges,
            })),
          );
          const [booking] = await this.tx.bookings.create(
            [
              {
                _id: bookingId,
                ownerId: actor.userId,
                hotelId,
                roomIds,
                checkIn: input.checkIn,
                checkOut: input.checkOut,
                guestCount: snapshots.reduce(
                  (n, r) => n + r.adults + r.childrenAges.length,
                  0,
                ),
                total: stayTotal(
                  snapshots.map((r) => r.nightlyPrice),
                  nights.length,
                ),
                currency: h.currency,
                terms: {
                  hotelName: h.name,
                  address: h.address,
                  timeZone: h.timeZone,
                  checkInTime: h.checkInTime,
                  checkOutTime: h.checkOutTime,
                  tiers: h.tiers,
                  policyVersion: h.policyVersion,
                  rooms: snapshots,
                },
                status: 'pending',
                holdExpiresAt: new Date(now.getTime() + 600000),
                createdAt: now,
                idempotencyKey: key,
                requestHash: hash,
                actions: [],
              },
            ],
            { session },
          );
          await this.tx.locks.insertMany(
            roomIds.flatMap((roomId) =>
              nights.map((localDate) => ({ roomId, localDate, bookingId })),
            ),
            { session },
          );
          await this.tx.rooms.updateMany(
            { _id: { $in: roomIds } },
            { everReserved: true },
            { session },
          );
          return ownerView(bookingView(booking));
        });
      } catch (error) {
        const replay = await existing();
        if (replay) return replay;
        if (
          attempt < 2 &&
          (await this.tx.bookings.exists({
            hotelId,
            roomIds: { $in: roomIds },
            status: 'pending',
            holdExpiresAt: { $lte: this.tx.clock.now() },
          }))
        ) {
          await this.lifecycle.reconcileHotel(hotelId);
          continue;
        }
        throw error;
      }
    }
    throw new ConflictException('Inventory changed; retry');
  }
}
