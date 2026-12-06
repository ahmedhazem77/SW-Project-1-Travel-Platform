import { createHash } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import type { QueryFilter } from 'mongoose';
import type { BookingRecord } from './schemas/hotel-booking.schema';
import type { AdminBookingFilter, AdminBookingSummary } from '../common/admin-booking-read';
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
import { bookingView } from './booking-view';
import type { BookingView } from './booking-view';
import { BookingLifecycleService } from './booking-lifecycle.service';
import { isBookable } from '../rooms/room-availability';
@Injectable()
export class HotelBookingsService {
  constructor(
    private readonly tx: InventoryTransactionService,
    private readonly deps: HotelDependencies,
    private readonly lifecycle: BookingLifecycleService,
  ) {}
  async get(actor: Actor, id: Types.ObjectId): Promise<BookingView> {
    let b = await this.tx.bookings
      .findById(id)
      .lean()
      .orFail(new NotFoundException('Reservation not found'));
    if (actor.role === 'hotel_moderator')
      await this.deps.assertModerator(actor, b.hotelId);
    else requireOwnerOrAdmin(actor, b.ownerId);
    await this.lifecycle.reconcileHotel(b.hotelId);
    b = await this.tx.bookings.findById(id).lean().orFail();
    return bookingView(b);
  }
  async hasUpcomingConfirmedBookings(userId: string): Promise<boolean> {
    const bookings = await this.tx.bookings
      .find({
        ownerId: new Types.ObjectId(userId),
        status: 'confirmed',
      })
      .select('checkOut terms.timeZone')
      .lean();

    const now = this.tx.clock.now();

    return bookings.some(
      (booking) =>
        booking.checkOut >= localDateAt(now, booking.terms.timeZone),
    );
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
      groups: Record<BookingGroup, BookingView[]> = {
        upcoming: [],
        past: [],
        cancelled: [],
      };
    for (const b of filtered.slice((q.page - 1) * q.limit, q.page * q.limit))
      groups[group(b.status)].push(bookingView(b));
    return {
      groups,
      total: filtered.length,
      groupCounts,
      page: q.page,
      limit: q.limit,
    };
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
        ...bookingView(b),
        guestName: names.get(b.ownerId.toString())!,
      })),
      total,
      page: q.page,
      limit: q.limit,
    };
  }
  // Administrative summary reads use stored booking state; no inventory mutations.
  async countAdminBookings(filter: AdminBookingFilter): Promise<number> {
    return this.tx.bookings.countDocuments(this.adminBookingQuery(filter)).exec();
  }

  private adminBookingQuery(filter: AdminBookingFilter): QueryFilter<BookingRecord> {
    const { travelStart, ...rest } = filter;
    const checkIn = travelStart ? {
      ...(travelStart.$gte ? { $gte: travelStart.$gte.toISOString().slice(0, 10) } : {}),
      ...(travelStart.$lte ? { $lte: travelStart.$lte.toISOString().slice(0, 10) } : {}),
    } : undefined;
    return { ...rest, ...(checkIn ? { checkIn } : {}) } as QueryFilter<BookingRecord>;
  }

  async readAdminBookings(filter: AdminBookingFilter, offset: number, limit: number): Promise<AdminBookingSummary[]> {
    const rows = await this.tx.bookings.find(this.adminBookingQuery(filter))
      .select('_id ownerId reference status total currency createdAt hotelId terms.hotelName checkIn checkOut')
      .sort({ createdAt: -1, _id: -1 }).skip(offset).limit(limit).lean().exec();
    return rows.map((row) => ({
      id: String(row._id), type: 'hotel', userId: String(row.ownerId),
      bookingReference: row.reference ?? null, status: row.status,
      amountMinor: row.total, currency: row.currency, createdAt: row.createdAt,
      providers: row.hotelId ? [{ id: String(row.hotelId), name: row.terms?.hotelName ?? null }] : [],
      travelStart: row.checkIn ?? null,
      travelEnd: row.checkOut ?? null,
    }));
  }

  async create(
    actor: Actor,
    value: CreateBookingDto,
    key: string,
  ): Promise<BookingView> {
    if (actor.role !== 'traveler')
      throw new ForbiddenException('Traveler account required');
    if (typeof key !== 'string' || !key.trim() || key.length > 128)
      invalid('Idempotency-Key is required (maximum 128 characters)');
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
    if (previous) return this.get(actor, new Types.ObjectId(previous.id));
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
          return bookingView(booking);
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
