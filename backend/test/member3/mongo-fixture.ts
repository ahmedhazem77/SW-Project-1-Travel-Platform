import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { createConnection } from 'mongoose';
import { hotelModels } from '../../src/hotel-bookings/member3-persistence.module';
import { InventoryTransactionService } from '../../src/hotel-bookings/inventory-transaction.service';
import { systemClock } from '../../src/hotels/hotel.types';
import type { Clock } from '../../src/hotels/hotel.types';
// The fixture's own Mongo driver must share Node's module realm with BSON.
// Jest's ESM/CJS bridge otherwise drops Map-based client handshake metadata.
const { MongoMemoryReplSet } = createRequire(import.meta.url)('mongodb-memory-server') as typeof import('mongodb-memory-server');

export async function createMongoFixture(clock: Clock = systemClock) {
  const server = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger', ip: '127.0.0.1' }, instanceOpts: [{ launchTimeout: 60000, args: ['--wiredTigerCacheSizeGB', '0.25'] }], binary: { version: '8.0.17' } });
  const dbName = 'member3_test_' + randomUUID().replaceAll('-', '');
  const uri = server.getUri(dbName);
  const connection = await createConnection(uri).asPromise();
  try {
    for (const def of hotelModels) await connection.model(def.name, def.schema).init();
    const tx = new InventoryTransactionService(connection, clock, connection.model('Hotel'), connection.model('Room'), connection.model('RoomAvailability'), connection.model('HotelBooking'), connection.model('RoomNightLock'));
    return { uri, connection, tx, close: async () => { try { await connection.dropDatabase(); } finally { await connection.close(); await server.stop(); } } };
  } catch (error) { await connection.close(); await server.stop(); throw error; }
}
