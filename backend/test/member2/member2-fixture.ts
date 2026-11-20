import { ForbiddenException, Module, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext, Provider } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import { createRequire } from 'node:module';
import { Types } from 'mongoose';
import { JwtAuthGuard } from '../../src/auth/guards/jwt-auth.guard';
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

  async authenticate(context: ExecutionContext): Promise<FlightActor> {
    const request = context.switchToHttp().getRequest<Request>();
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

// Test only. Provides the adapters the way the real wiring module does: as
// global providers under the three flight tokens.
@Module({})
class TestAdaptersModule {}

export async function createFlightModule(
  uri: string,
  adapters: { identity?: TestIdentity; payments?: RecordingPort; notifications?: RecordingPort } = {},
) {
  const providers: { provide: symbol; useValue: unknown }[] = [];
  if (adapters.identity) providers.push({ provide: FLIGHT_IDENTITY, useValue: adapters.identity });
  if (adapters.payments) providers.push({ provide: FLIGHT_PAYMENTS, useValue: adapters.payments });
  if (adapters.notifications) providers.push({ provide: FLIGHT_NOTIFICATIONS, useValue: adapters.notifications });
  // The flight module loads Member 4's receivers, and StripeService reads its key with
  // getOrThrow. A dummy key is enough: these tests never reach Stripe.
  process.env.STRIPE_SECRET_KEY ??= 'sk_test_dummy_not_real';
  return Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      MongooseModule.forRoot(uri),
      FlightBookingsModule,
      ...(providers.length
        ? [{ module: TestAdaptersModule, global: true, providers: providers as Provider[], exports: providers.map((p) => p.provide) }]
        : []),
    ],
  })
    // Member 4's notification and refund controllers (loaded with the receivers) use Member 1's
    // guard. These tests never call them, so a guard that refuses everything is enough.
    .overrideGuard(JwtAuthGuard)
    .useValue({ canActivate: () => false })
    .compile();
}
