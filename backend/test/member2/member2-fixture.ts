import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import { createRequire } from 'node:module';
import { Types } from 'mongoose';
import { FlightBookingsModule } from '../../src/flight-bookings/flight-bookings.module';
import {
  FLIGHT_IDENTITY,
  FLIGHT_NOTIFICATIONS,
  FLIGHT_PAYMENTS,
} from '../../src/flights/flight-dependencies';
import type {
  FlightAction,
  FlightActionPort,
  FlightActor,
  FlightIdentityPort,
  FlightRole,
} from '../../src/flights/flight-dependencies';

// Same trick as the Member 3 fixture: load the memory server through Node's
// own require so the Mongo driver works under Jest's ESM mode.
const { MongoMemoryReplSet } = createRequire(process.cwd() + '/package.json')(
  'mongodb-memory-server',
) as typeof import('mongodb-memory-server');

// Test only. The real identity comes from Member 1.
export class TestIdentity implements FlightIdentityPort {
  assignments = new Map<string, string>(); // moderator user id -> airline id

  async authenticate(request: Request): Promise<FlightActor> {
    const id = request.headers['x-test-user'];
    if (typeof id !== 'string') throw new UnauthorizedException('Sign in first');
    const role = (request.headers['x-test-role'] as FlightRole | undefined) ?? 'traveler';
    return { userId: new Types.ObjectId(id), role };
  }

  async assertAirlineAssignment(actor: FlightActor, airlineId: Types.ObjectId): Promise<void> {
    if (this.assignments.get(String(actor.userId)) !== String(airlineId)) {
      throw new ForbiddenException('Not your airline');
    }
  }
}

// Test only. Stands in for Member 4's receivers.
export class RecordingPort implements FlightActionPort {
  delivered: FlightAction[] = [];
  async deliver(action: FlightAction): Promise<void> {
    this.delivered.push(action);
  }
}

export async function startMongo() {
  return MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    instanceOpts: [{ launchTimeout: 60000, args: ['--wiredTigerCacheSizeGB', '0.25'] }],
  });
}

export async function createFlightModule(
  uri: string,
  adapters: { identity?: TestIdentity; payments?: RecordingPort; notifications?: RecordingPort } = {},
) {
  let builder = Test.createTestingModule({
    imports: [MongooseModule.forRoot(uri), FlightBookingsModule],
  });
  if (adapters.identity) builder = builder.overrideProvider(FLIGHT_IDENTITY).useValue(adapters.identity);
  if (adapters.payments) builder = builder.overrideProvider(FLIGHT_PAYMENTS).useValue(adapters.payments);
  if (adapters.notifications) {
    builder = builder.overrideProvider(FLIGHT_NOTIFICATIONS).useValue(adapters.notifications);
  }
  return builder.compile();
}
