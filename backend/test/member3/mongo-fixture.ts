import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { createConnection } from 'mongoose';
import { hotelModels } from '../../src/hotel-bookings/member3-persistence.module';
import { InventoryTransactionService } from '../../src/hotel-bookings/inventory-transaction.service';
import { systemClock } from '../../src/hotels/hotel.types';
import type { Clock } from '../../src/hotels/hotel.types';
import type { HotelRecord } from '../../src/hotels/schemas/hotel.schema';
import type { RoomRecord } from '../../src/rooms/schemas/room.schema';
import type { AvailabilityRecord } from '../../src/rooms/schemas/room-availability.schema';
import type { BookingRecord } from '../../src/hotel-bookings/schemas/hotel-booking.schema';
import type { LockRecord } from '../../src/hotel-bookings/schemas/room-night-lock.schema';
// The fixture's own Mongo driver must share Node's module realm with BSON.
// Jest's ESM/CJS bridge otherwise drops Map-based client handshake metadata.
const { MongoMemoryReplSet } = createRequire(process.cwd() + '/package.json')(
  'mongodb-memory-server',
) as typeof import('mongodb-memory-server');

export async function createMongoFixture(clock: Clock = systemClock) {
  const server = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger', ip: '127.0.0.1' },
    instanceOpts: [
      { launchTimeout: 60000, args: ['--wiredTigerCacheSizeGB', '0.25'] },
    ],
    binary: { version: '8.0.17' },
  });
  const dbName = 'member3_test_' + randomUUID().replaceAll('-', '');
  const uri = server.getUri(dbName);
  const connection = await createConnection(uri).asPromise();
  try {
    for (const def of hotelModels)
      await connection.model(def.name, def.schema).init();
    const tx = new InventoryTransactionService(
      connection,
      clock,
      connection.model<HotelRecord>('Hotel'),
      connection.model<RoomRecord>('Room'),
      connection.model<AvailabilityRecord>('RoomAvailability'),
      connection.model<BookingRecord>('HotelBooking'),
      connection.model<LockRecord>('RoomNightLock'),
    );
    return {
      uri,
      connection,
      tx,
      close: async () => {
        try {
          await connection.dropDatabase();
        } finally {
          await connection.close();
          await server.stop();
        }
      },
    };
  } catch (error) {
    await connection.close();
    await server.stop();
    throw error;
  }
}
