import {
  Inject,
  Injectable,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { ClientSession, Connection, Model } from 'mongoose';
import type { OnModuleInit } from '@nestjs/common';
import { CLOCK } from '../hotels/hotel.types';
import type { Clock } from '../hotels/hotel.types';
import type { HotelRecord } from '../hotels/schemas/hotel.schema';
import type { RoomRecord } from '../rooms/schemas/room.schema';
import type { AvailabilityRecord } from '../rooms/schemas/room-availability.schema';
import type { BookingRecord } from './schemas/hotel-booking.schema';
import type { LockRecord } from './schemas/room-night-lock.schema';

@Injectable()
export class InventoryTransactionService implements OnModuleInit {
  constructor(
    @InjectConnection() readonly connection: Connection,
    @Inject(CLOCK) readonly clock: Clock,
    @InjectModel('Hotel') readonly hotels: Model<HotelRecord>,
    @InjectModel('Room') readonly rooms: Model<RoomRecord>,
    @InjectModel('RoomAvailability')
    readonly availability: Model<AvailabilityRecord>,
    @InjectModel('HotelBooking') readonly bookings: Model<BookingRecord>,
    @InjectModel('RoomNightLock') readonly locks: Model<LockRecord>,
  ) {}
  async onModuleInit(): Promise<void> {
    // Never accept inventory writes before the actual database uniqueness guards exist.
    // A conflicting historical dataset must fail startup, never be silently deleted.
    for (const model of [
      this.hotels,
      this.rooms,
      this.availability,
      this.bookings,
      this.locks,
    ])
      await model.createIndexes();
  }
  async run<T>(
    hotelId: Types.ObjectId,
    roomIds: readonly Types.ObjectId[],
    work: (session: ClientSession, now: Date) => Promise<T>,
  ): Promise<T> {
    const session = await this.connection.startSession();
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        session.startTransaction();
        try {
          const h = await this.hotels.updateOne(
            { _id: hotelId },
            { $inc: { inventoryRevision: 1 } },
            { session },
          );
          if (!h.matchedCount) throw new NotFoundException('Hotel not found');
          for (const id of [...roomIds].sort((a, b) =>
            a.toString().localeCompare(b.toString()),
          )) {
            const r = await this.rooms.updateOne(
              { _id: id, hotelId },
              { $inc: { inventoryRevision: 1 } },
              { session },
            );
            if (!r.matchedCount)
              throw new NotFoundException('Room not found in hotel');
          }
          const result = await work(session, this.clock.now());
          for (let commitAttempt = 0; ; commitAttempt++) {
            try {
              await session.commitTransaction();
              break;
            } catch (error) {
              if (hasLabel(error, 'UnknownTransactionCommitResult')) {
                if (commitAttempt < 2) continue;
                throw new ServiceUnavailableException(
                  'Transaction result uncertain; retry with the same idempotency key',
                );
              }
              throw error;
            }
          }
          return result;
        } catch (error) {
          if (session.inTransaction()) await session.abortTransaction();
          if (hasLabel(error, 'TransientTransactionError')) {
            if (attempt < 2) {
              await delay(25 * (attempt + 1));
              continue;
            }
            throw new ServiceUnavailableException(
              'Inventory busy; retry safely',
            );
          }
          if ((error as { code?: number }).code === 11000)
            throw new ConflictException(
              'Inventory or unique identifier conflict',
            );
          throw error;
        }
      }
      throw new ServiceUnavailableException('Inventory busy');
    } finally {
      await session.endSession();
    }
  }
}
function hasLabel(error: unknown, label: string): boolean {
  return (
    typeof (error as { hasErrorLabel?: unknown })?.hasErrorLabel ===
      'function' &&
    (error as { hasErrorLabel(s: string): boolean }).hasErrorLabel(label)
  );
}
