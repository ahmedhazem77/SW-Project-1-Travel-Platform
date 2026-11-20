import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Types } from 'mongoose';

export type FlightRole = 'traveler' | 'airline_moderator' | 'admin';

export interface FlightActor {
  userId: Types.ObjectId;
  role: FlightRole;
}

// Bound to Member 1's login (see docs/member2-flights.md). Until it is bound,
// every protected route answers 503. It gets the whole execution context so the
// adapter can run Member 1's own guard.
export interface FlightIdentityPort {
  authenticate(context: ExecutionContext): Promise<FlightActor>;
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

// Member 4's BookingPaymentsReceiver refunds any successful payment id it is given:
// RefundsService.requestRefund does not compare the payment's booking, user or currency
// with the action. Until it does, refund requests are not handed over. Set to true
// only after Member 4 adds that check (see the PR for integ/flights-payments).
export const REFUND_PAYMENT_CHECKED_BY_PROVIDER = false;

const ROLES: FlightRole[] = ['traveler', 'airline_moderator', 'admin'];

function required<T>(port: T | null | undefined, name: string): T {
  if (!port) {
    throw new ServiceUnavailableException(
      `Flight integration unavailable: ${name}`,
    );
  }
  return port;
}

// The three adapters are provided by whoever wires the app (plain tokens, from
// any module) and are looked up when first used, not injected. Injecting them
// at start-up would make a loop: the login adapter needs Member 1's guard, which
// needs the users service, which needs flight bookings, which need this class.
// A missing adapter fails closed with 503.
@Injectable()
export class FlightDependencies {
  constructor(private readonly moduleRef: ModuleRef) {}

  private port<T>(token: symbol): T | null {
    try {
      return this.moduleRef.get<T>(token, { strict: false });
    } catch {
      return null;
    }
  }

  private get identity() {
    return this.port<FlightIdentityPort>(FLIGHT_IDENTITY);
  }

  private get payments() {
    return this.port<FlightActionPort>(FLIGHT_PAYMENTS);
  }

  private get notifications() {
    return this.port<FlightActionPort>(FLIGHT_NOTIFICATIONS);
  }

  async authenticate(context: ExecutionContext): Promise<FlightActor> {
    const actor = await required(this.identity, 'identity').authenticate(context);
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

  // Kinds that are not handed over yet. The worker skips them, so they cannot crowd out
  // the actions that can be delivered.
  heldKinds(): FlightActionKind[] {
    return REFUND_PAYMENT_CHECKED_BY_PROVIDER ? [] : ['refund-request'];
  }

  async deliver(action: FlightAction): Promise<void> {
    if (this.heldKinds().includes(action.kind)) {
      // Fail closed: the action stays pending and is retried.
      throw new ServiceUnavailableException(
        'Refund delivery is held until Payments checks that the payment belongs to the booking, user and currency of the action',
      );
    }
    const toPayments =
      action.kind === 'refund-request' ||
      action.kind === 'expiry-intent-cancellation';
    await required(
      toPayments ? this.payments : this.notifications,
      toPayments ? 'payments' : 'notifications',
    ).deliver(action);
  }
}
