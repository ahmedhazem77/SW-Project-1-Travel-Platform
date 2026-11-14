import { createHash } from 'node:crypto';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { InventoryTransactionService } from './inventory-transaction.service';
import { HotelDependencies } from '../hotels/hotel-dependencies';
import type { Actor } from '../hotels/hotel-dependencies';
import { requireOwnerOrAdmin } from '../hotels/hotel-access.guard';
import { validateInput } from '../hotels/dto/hotel.dto';
import { invalid, localDateAt, stayNights, stayTotal, validateGuests } from '../hotels/hotel-rules';
import { CreateBookingDto } from './dto/booking.dto';
import { bookingView } from './booking-view';
import type { BookingView } from './booking-view';
import { BookingLifecycleService } from './booking-lifecycle.service';
@Injectable()
export class HotelBookingsService {
  constructor(private readonly tx: InventoryTransactionService, private readonly deps: HotelDependencies, private readonly lifecycle: BookingLifecycleService) {}
  async get(actor: Actor, id: Types.ObjectId): Promise<BookingView> {
    let b = await this.tx.bookings.findById(id).lean().orFail(new NotFoundException('Reservation not found'));
    if (actor.role === 'hotel_moderator') await this.deps.assertModerator(actor, b.hotelId); else requireOwnerOrAdmin(actor, b.ownerId);
    await this.lifecycle.reconcileHotel(b.hotelId);
    b = await this.tx.bookings.findById(id).lean().orFail();
    return bookingView(b);
  }
  async create(actor: Actor, value: CreateBookingDto, key: string): Promise<BookingView> {
    if (actor.role !== 'traveler') throw new ForbiddenException('Traveler account required');
    if (typeof key !== 'string' || !key.trim() || key.length > 128) invalid('Idempotency-Key is required (maximum 128 characters)');
    const input = validateInput(CreateBookingDto, value);
    input.hotelId = new Types.ObjectId(input.hotelId).toHexString();
    input.rooms = input.rooms.map(r => ({ ...r, roomId: new Types.ObjectId(r.roomId).toHexString() }));
    if (new Set(input.rooms.map(r => r.roomId)).size !== input.rooms.length) invalid('Duplicate room IDs');
    const normalized = { ...input, rooms: input.rooms.map(r => ({ ...r, childrenAges: [...r.childrenAges].sort((a, b) => a - b) })).sort((a, b) => a.roomId.localeCompare(b.roomId)) };
    const hash = createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
    const existing = async () => {
      const b = await this.tx.bookings.findOne({ ownerId: actor.userId, idempotencyKey: key }).lean();
      if (!b) return null;
      if (b.requestHash !== hash) throw new ConflictException('Idempotency key already used for another request');
      return bookingView(b);
    };
    const previous = await existing(); if (previous) return this.get(actor, new Types.ObjectId(previous.id));
    const hotelId = new Types.ObjectId(input.hotelId), roomIds = input.rooms.map(r => new Types.ObjectId(r.roomId)), bookingId = new Types.ObjectId();
    const nights = stayNights(input.checkIn, input.checkOut);
    await this.lifecycle.reconcileHotel(hotelId);
    for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await this.tx.run(hotelId, roomIds, async (session, now) => {
        const h = await this.tx.hotels.findById(hotelId).session(session).orFail();
        if (!h.active) throw new ConflictException('Hotel is inactive');
        if (input.checkIn < localDateAt(now, h.timeZone)) invalid('Check-in cannot be in the past');
        const records = await this.tx.rooms.find({ _id: { $in: roomIds }, hotelId }).session(session).lean();
        if (records.length !== roomIds.length || records.some(r => !r.active)) throw new ConflictException('Selected room is unavailable');
        const ranges = await this.tx.availability.find({ roomId: { $in: roomIds } }).session(session).lean();
        for (const room of records) for (const night of nights) {
          const rr = ranges.filter(r => r.roomId.equals(room._id));
          if (!rr.some(r => r.kind === 'bookable' && r.start <= night && r.end > night) || rr.some(r => r.kind === 'blocked' && r.start <= night && r.end > night)) throw new ConflictException('Room is not available for the entire stay');
        }
        const snapshots = normalized.rooms.map(r => {
          const actual = records.find(v => v._id.toString() === r.roomId)!;
          return { roomId: r.roomId, roomNumber: actual.roomNumber, type: actual.type, beds: actual.beds, occupancy: actual.occupancy, nightlyPrice: actual.nightlyPrice, adults: r.adults, childrenAges: r.childrenAges };
        });
        validateGuests(snapshots.map(r => ({ capacity: r.occupancy, adults: r.adults, childrenAges: r.childrenAges })));
        const [booking] = await this.tx.bookings.create([{
          _id: bookingId, ownerId: actor.userId, hotelId, roomIds, checkIn: input.checkIn, checkOut: input.checkOut,
          guestCount: snapshots.reduce((n, r) => n + r.adults + r.childrenAges.length, 0), total: stayTotal(snapshots.map(r => r.nightlyPrice), nights.length), currency: h.currency,
          terms: { hotelName: h.name, address: h.address, timeZone: h.timeZone, checkInTime: h.checkInTime, checkOutTime: h.checkOutTime, tiers: h.tiers, policyVersion: h.policyVersion, rooms: snapshots },
          status: 'pending', holdExpiresAt: new Date(now.getTime() + 600000), createdAt: now, idempotencyKey: key, requestHash: hash, actions: [],
        }], { session });
        await this.tx.locks.insertMany(roomIds.flatMap(roomId => nights.map(localDate => ({ roomId, localDate, bookingId }))), { session });
        await this.tx.rooms.updateMany({ _id: { $in: roomIds } }, { everReserved: true }, { session });
        return bookingView(booking);
      });
    } catch (error) {
      const replay = await existing(); if (replay) return replay;
      if (attempt < 2 && await this.tx.bookings.exists({ hotelId, roomIds: { $in: roomIds }, status: 'pending', holdExpiresAt: { $lte: this.tx.clock.now() } })) { await this.lifecycle.reconcileHotel(hotelId); continue; }
      throw error;
    }
    }
    throw new ConflictException('Inventory changed; retry');
  }
}
