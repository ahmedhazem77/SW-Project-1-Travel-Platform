import {
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { InventoryTransactionService } from '../hotel-bookings/inventory-transaction.service';
import { HotelDependencies } from '../hotels/hotel-dependencies';
import type { Actor } from '../hotels/hotel-dependencies';
import { validateInput } from '../hotels/dto/hotel.dto';
import {
  integer,
  invalid,
  stayNights,
  stayTotal,
  localDateAt,
  daysBetween,
} from '../hotels/hotel-rules';
import type { DateRange } from '../hotels/hotel.types';
import { AvailableRoomsDto } from '../hotels/dto/hotel-search.dto';
import { isBookable } from './room-availability';
import { CreateRoomDto, UpdateRoomDto, AvailabilityDto } from './dto/room.dto';
import type { RoomRecord } from './schemas/room.schema';
import { BookingLifecycleService } from '../hotel-bookings/booking-lifecycle.service';
export function roomView(r: RoomRecord) {
  return {
    id: r._id.toString(),
    hotelId: r.hotelId.toString(),
    roomNumber: r.roomNumber,
    type: r.type,
    beds: r.beds,
    occupancy: r.occupancy,
    nightlyPrice: r.nightlyPrice,
    active: r.active,
  };
}
@Injectable()
export class RoomsService {
  constructor(
    private readonly tx: InventoryTransactionService,
    private readonly deps: HotelDependencies,
    private readonly lifecycle: BookingLifecycleService,
  ) {}
  private async occupied(
    roomId: Types.ObjectId,
    session: ClientSession,
    now: Date,
  ) {
    const locks = await this.tx.locks.find({ roomId }).session(session).lean();
    const bookings = await this.tx.bookings
      .find({
        _id: { $in: locks.map((l) => l.bookingId) },
        $or: [
          { status: 'confirmed' },
          { status: 'pending', holdExpiresAt: { $gt: now } },
        ],
      })
      .session(session)
      .lean();
    const active = new Set(bookings.map((b) => b._id.toString()));
    return locks.filter((l) => active.has(l.bookingId.toString()));
  }
  async create(actor: Actor, hotelId: Types.ObjectId, value: CreateRoomDto) {
    await this.deps.assertModerator(actor, hotelId);
    const input = validateInput(CreateRoomDto, value);
    integer(input.nightlyPrice, 1);
    return this.tx.run(hotelId, [], async (session) =>
      roomView(
        (await this.tx.rooms.create([{ ...input, hotelId }], { session }))[0],
      ),
    );
  }
  async update(
    actor: Actor,
    hotelId: Types.ObjectId,
    roomId: Types.ObjectId,
    value: UpdateRoomDto,
  ) {
    await this.deps.assertModerator(actor, hotelId);
    const input = validateInput(UpdateRoomDto, value);
    await this.lifecycle.reconcileHotel(hotelId);
    if (input.nightlyPrice !== undefined) integer(input.nightlyPrice, 1);
    return this.tx.run(hotelId, [roomId], async (session, now) => {
      if (
        input.active === false &&
        (await this.occupied(roomId, session, now)).length
      )
        throw new ConflictException('Reserved room cannot be deactivated');
      const r = await this.tx.rooms
        .findOneAndUpdate(
          { _id: roomId, hotelId },
          { $set: input },
          { session, returnDocument: 'after' },
        )
        .orFail(new NotFoundException('Room not found'));
      return roomView(r);
    });
  }
  async remove(actor: Actor, hotelId: Types.ObjectId, roomId: Types.ObjectId) {
    await this.deps.assertModerator(actor, hotelId);
    await this.lifecycle.reconcileHotel(hotelId);
    await this.tx.run(hotelId, [roomId], async (session) => {
      const r = await this.tx.rooms.findById(roomId).session(session).orFail();
      if (r.everReserved)
        throw new ConflictException(
          'Previously reserved rooms cannot be deleted',
        );
      if (await this.tx.locks.exists({ roomId }).session(session))
        throw new ConflictException('Reserved room cannot be deleted');
      await this.tx.availability.deleteMany({ roomId }, { session });
      await r.deleteOne({ session });
    });
  }
  async setRange(
    actor: Actor,
    hotelId: Types.ObjectId,
    roomId: Types.ObjectId,
    value: AvailabilityDto,
  ) {
    await this.deps.assertModerator(actor, hotelId);
    const input = validateInput(AvailabilityDto, value);
    await this.lifecycle.reconcileHotel(hotelId);
    if (input.remove && !input.rangeId)
      invalid('Range ID required for removal');
    if (!input.remove && daysBetween(input.start!, input.end!) <= 0)
      invalid('Range end must follow start');
    const newId = new Types.ObjectId();
    return this.tx.run(hotelId, [roomId], async (session, now) => {
      const old = input.rangeId
        ? await this.tx.availability
            .findOne({ _id: input.rangeId, roomId })
            .session(session)
        : null;
      if (input.rangeId && !old)
        throw new NotFoundException('Range not found in room');
      if (input.remove) await old!.deleteOne({ session });
      else {
        const overlap = await this.tx.availability
          .exists({
            roomId,
            kind: input.kind,
            start: { $lt: input.end },
            end: { $gt: input.start },
            ...(old ? { _id: { $ne: old._id } } : {}),
          })
          .session(session);
        if (overlap)
          throw new ConflictException('Overlapping availability ranges');
        if (old) {
          Object.assign(old, {
            start: input.start,
            end: input.end,
            kind: input.kind,
          });
          await old.save({ session });
        } else
          await this.tx.availability.create(
            [
              {
                _id: newId,
                roomId,
                start: input.start,
                end: input.end,
                kind: input.kind,
              },
            ],
            { session },
          );
      }
      const ranges = await this.tx.availability
        .find({ roomId })
        .session(session)
        .lean();
      const occupied = await this.occupied(roomId, session, now);
      if (
        occupied.some(
          (l) =>
            !ranges.some(
              (r) =>
                r.kind === 'bookable' &&
                r.start <= l.localDate &&
                r.end > l.localDate,
            ) ||
            ranges.some(
              (r) =>
                r.kind === 'blocked' &&
                r.start <= l.localDate &&
                r.end > l.localDate,
            ),
        )
      )
        throw new ConflictException(
          'Availability change affects a reservation',
        );
      return {
        id: (old?._id ?? newId).toString(),
        roomId: roomId.toString(),
        ...(input.remove
          ? { removed: true }
          : {
              kind: input.kind,
              start: input.start,
              end: input.end,
              removed: false,
            }),
      };
    });
  }
  async listRooms(actor: Actor, hotelId: Types.ObjectId) {
    await this.deps.assertModerator(actor, hotelId);
    return (
      await this.tx.rooms.find({ hotelId }).sort({ roomNumber: 1 }).lean()
    ).map(roomView);
  }
  async listRanges(
    actor: Actor,
    hotelId: Types.ObjectId,
    roomId: Types.ObjectId,
  ) {
    await this.deps.assertModerator(actor, hotelId);
    if (!(await this.tx.rooms.exists({ _id: roomId, hotelId })))
      throw new NotFoundException('Room not found in hotel');
    return (
      await this.tx.availability
        .find({ roomId })
        .sort({ start: 1, _id: 1 })
        .lean()
    ).map((r) => ({
      id: r._id.toString(),
      roomId: r.roomId.toString(),
      kind: r.kind,
      start: r.start,
      end: r.end,
    }));
  }
  private async inventory(hotelId: Types.ObjectId, range: DateRange) {
    const nights = stayNights(range.start, range.end);
    await this.lifecycle.reconcileHotel(hotelId);
    const hotel = await this.tx.hotels
      .findById(hotelId)
      .lean()
      .orFail(new NotFoundException('Hotel not found'));
    const rooms = await this.tx.rooms.find({ hotelId }).sort({ _id: 1 }).lean();
    const ranges = await this.tx.availability
      .find({ roomId: { $in: rooms.map((r) => r._id) } })
      .lean();
    const bookings = await this.tx.bookings
      .find({
        hotelId,
        checkIn: { $lt: range.end },
        checkOut: { $gt: range.start },
        $or: [
          { status: { $in: ['confirmed', 'completed'] } },
          { status: 'pending', holdExpiresAt: { $gt: this.tx.clock.now() } },
        ],
      })
      .lean();
    return { nights, hotel, rooms, ranges, bookings };
  }
  async available(hotelId: Types.ObjectId, range: DateRange) {
    const { nights, hotel, rooms, ranges, bookings } = await this.inventory(
      hotelId,
      range,
    );
    if (!hotel.active) return [];
    if (range.start < localDateAt(this.tx.clock.now(), hotel.timeZone))
      invalid('Check-in cannot be in the past');
    return rooms
      .filter(
        (r) =>
          r.active &&
          nights.every(
            (night) =>
              isBookable(ranges, r._id.toString(), night) &&
              !bookings.some(
                (b) =>
                  b.status !== 'completed' &&
                  b.roomIds.some((id) => id.equals(r._id)) &&
                  b.checkIn <= night &&
                  b.checkOut > night,
              ),
          ),
      )
      .map((r) => ({
        ...roomView(r),
        stayTotal: stayTotal([r.nightlyPrice], nights.length),
      }));
  }
  async availablePage(hotelId: Types.ObjectId, value: AvailableRoomsDto) {
    const q = validateInput(AvailableRoomsDto, value);
    const rooms = await this.available(hotelId, {
      start: q.checkIn,
      end: q.checkOut,
    });
    return {
      items: rooms.slice((q.page - 1) * q.limit, q.page * q.limit),
      total: rooms.length,
      page: q.page,
      limit: q.limit,
    };
  }
  async calendar(actor: Actor, hotelId: Types.ObjectId, range: DateRange) {
    await this.deps.assertModerator(actor, hotelId);
    const { nights, hotel, rooms, ranges, bookings } = await this.inventory(
      hotelId,
      range,
    );
    return rooms.flatMap((r) =>
      nights.map((localDate) => {
        const matches = bookings.filter(
          (b) =>
            b.roomIds.some((id) => id.equals(r._id)) &&
            b.checkIn <= localDate &&
            b.checkOut > localDate,
        );
        const booking =
          matches.find((b) => b.status !== 'completed') ?? matches[0];
        const state: 'held' | 'booked' | 'available' | 'blocked' = booking
          ? booking.status === 'pending'
            ? 'held'
            : 'booked'
          : hotel.active &&
              r.active &&
              isBookable(ranges, r._id.toString(), localDate)
            ? 'available'
            : 'blocked';
        return {
          roomId: r._id.toString(),
          localDate,
          state,
          ...(booking
            ? {
                bookingId: booking._id.toString(),
                reference: booking.reference,
              }
            : {}),
        };
      }),
    );
  }
}
