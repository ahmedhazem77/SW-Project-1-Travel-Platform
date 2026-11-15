import {
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Types } from 'mongoose';

export type FlightRole = 'traveler' | 'airline_moderator' | 'admin';

export interface FlightActor {
  userId: Types.ObjectId;
  role: FlightRole;
}

// Member 1 provides this. Until then every protected route answers 503.
export interface FlightIdentityPort {
  authenticate(request: Request): Promise<FlightActor>;
  assertAirlineAssignment(
    actor: FlightActor,
    airlineId: Types.ObjectId,
  ): Promise<void>;
}

export type FlightActionKind =
  | 'confirmation-notification'
  | 'cancellation-notification'
  | 'expiry-notification'
  | 'schedule-change-notification'
  | 'refund-request'
  | 'expiry-intent-cancellation';

// Stored on the booking and handed to Member 4. The id is stable, so the
// receiver can drop a repeated delivery.
export interface FlightAction {
  id: string;
  bookingId: string;
  userId: string;
  kind: FlightActionKind;
  reference?: string;
  paymentId?: string;
  amountMinor?: number;
  currency?: string;
}

export interface FlightActionPort {
  deliver(action: FlightAction): Promise<void>;
}

export const FLIGHT_IDENTITY = Symbol('FLIGHT_IDENTITY');
export const FLIGHT_PAYMENTS = Symbol('FLIGHT_PAYMENTS');
export const FLIGHT_NOTIFICATIONS = Symbol('FLIGHT_NOTIFICATIONS');

const ROLES: FlightRole[] = ['traveler', 'airline_moderator', 'admin'];

function required<T>(port: T | null, name: string): T {
  if (!port) {
    throw new ServiceUnavailableException(
      `Flight integration unavailable: ${name}`,
    );
  }
  return port;
}

@Injectable()
export class FlightDependencies {
  constructor(
    @Inject(FLIGHT_IDENTITY) private readonly identity: FlightIdentityPort | null,
    @Inject(FLIGHT_PAYMENTS) private readonly payments: FlightActionPort | null,
    @Inject(FLIGHT_NOTIFICATIONS)
    private readonly notifications: FlightActionPort | null,
  ) {}

  async authenticate(request: Request): Promise<FlightActor> {
    const actor = await required(this.identity, 'identity').authenticate(request);
    if (!(actor.userId instanceof Types.ObjectId) || !ROLES.includes(actor.role)) {
      throw new ForbiddenException('Invalid authenticated actor');
    }
    return actor;
  }

  async assertAirlineModerator(
    actor: FlightActor,
    airlineId: Types.ObjectId,
  ): Promise<void> {
    if (actor.role !== 'airline_moderator') {
      throw new ForbiddenException('Airline moderator required');
    }
    await required(this.identity, 'identity').assertAirlineAssignment(
      actor,
      airlineId,
    );
  }

  async deliver(action: FlightAction): Promise<void> {
    const toPayments =
      action.kind === 'refund-request' ||
      action.kind === 'expiry-intent-cancellation';
    await required(
      toPayments ? this.payments : this.notifications,
      toPayments ? 'payments' : 'notifications',
    ).deliver(action);
  }
}
