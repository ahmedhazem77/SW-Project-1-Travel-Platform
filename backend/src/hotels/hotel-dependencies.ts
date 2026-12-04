import {
  Inject,
  Injectable,
  Optional,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Types } from 'mongoose';
import type { Request } from 'express';
import type { BookingAction } from '../hotel-bookings/schemas/hotel-booking.schema';
export interface Actor {
  userId: Types.ObjectId;
  role: 'traveler' | 'hotel_moderator' | 'admin';
}
export interface IdentityPort {
  authenticate(request: Request, context?: ExecutionContext): Promise<Actor>;
  assertHotelAssignment(actor: Actor, hotelId: Types.ObjectId): Promise<void>;
  guestNames(
    userIds: readonly Types.ObjectId[],
  ): Promise<ReadonlyMap<string, string>>;
}
export interface ReferencePort {
  validateDestination(
    cityId: Types.ObjectId,
    countryId: Types.ObjectId,
  ): Promise<void>;
  currency(code: string): Promise<{ code: string; minorUnitDigits: number }>;
}
export interface MediaPhoto {
  id: string;
  url: string;
  mime: string;
  bytes: number;
}
export interface MediaPort {
  resolvePhotos(
    ids: readonly string[],
    actor: Actor,
  ): Promise<readonly MediaPhoto[]>;
}
export interface ReviewSummary {
  average: number | null;
  count: number;
}
export interface ReviewPort {
  summaries(
    ids: readonly Types.ObjectId[],
  ): Promise<ReadonlyMap<string, ReviewSummary>>;
  list(
    id: Types.ObjectId,
    page: number,
    limit: number,
  ): Promise<{ items: readonly unknown[]; total: number }>;
}
export interface ActionPort {
  deliver(action: BookingAction): Promise<void>;
}
export const HOTEL_IDENTITY = Symbol('HOTEL_IDENTITY'),
  HOTEL_REFERENCE = Symbol('HOTEL_REFERENCE'),
  HOTEL_MEDIA = Symbol('HOTEL_MEDIA'),
  HOTEL_REVIEWS = Symbol('HOTEL_REVIEWS'),
  HOTEL_PAYMENTS = Symbol('HOTEL_PAYMENTS'),
  HOTEL_NOTIFICATIONS = Symbol('HOTEL_NOTIFICATIONS');
// Distinct composition token: local test overrides retain precedence.
export const HOTEL_RUNTIME_BINDINGS = Symbol('HOTEL_RUNTIME_BINDINGS');
export interface HotelRuntimeBindings {
  identity: IdentityPort;
  reference: ReferencePort;
  payments: ActionPort;
  notifications: ActionPort;
}
function required<T>(port: T | null, name: string): T {
  if (!port)
    throw new ServiceUnavailableException(
      'Hotel integration unavailable: ' + name,
    );
  return port;
}
@Injectable()
export class HotelDependencies {
  constructor(
    @Inject(HOTEL_IDENTITY) private readonly identity: IdentityPort | null,
    @Inject(HOTEL_REFERENCE) private readonly reference: ReferencePort | null,
    @Inject(HOTEL_MEDIA) private readonly media: MediaPort | null,
    @Inject(HOTEL_REVIEWS) private readonly reviews: ReviewPort | null,
    @Inject(HOTEL_PAYMENTS) private readonly payments: ActionPort | null,
    @Inject(HOTEL_NOTIFICATIONS)
    private readonly notifications: ActionPort | null,
    @Optional() private readonly moduleRef?: ModuleRef,
  ) {}
  // Look up application bindings only on use. Eagerly importing Auth/Payments
  // here would couple every hotel test/consumer to their full dependency graph.
  private runtime<K extends keyof HotelRuntimeBindings>(key: K): HotelRuntimeBindings[K] | null {
    try {
      return this.moduleRef?.get<HotelRuntimeBindings>(HOTEL_RUNTIME_BINDINGS, {
        strict: false,
      })?.[key] ?? null;
    } catch {
      return null;
    }
  }
  private get identityPort() {
    return this.identity ?? this.runtime('identity');
  }
  private get referencePort() {
    return this.reference ?? this.runtime('reference');
  }
  private get paymentsPort() {
    return this.payments ?? this.runtime('payments');
  }
  private get notificationsPort() {
    return this.notifications ?? this.runtime('notifications');
  }
  async authenticate(request: Request, context?: ExecutionContext): Promise<Actor> {
    const actor = await required(this.identityPort, 'identity').authenticate(
      request,
      context,
    );
    if (
      !(actor.userId instanceof Types.ObjectId) ||
      !['traveler', 'hotel_moderator', 'admin'].includes(actor.role)
    )
      throw new ForbiddenException('Invalid authenticated actor');
    return actor;
  }
  async assertModerator(actor: Actor, hotelId: Types.ObjectId): Promise<void> {
    if (actor.role !== 'hotel_moderator')
      throw new ForbiddenException('Assigned hotel moderator required');
    await required(this.identityPort, 'identity').assertHotelAssignment(
      actor,
      hotelId,
    );
  }
  async guestNames(userIds: readonly Types.ObjectId[]) {
    const identity = required(this.identityPort, 'identity');
    if (!userIds.length) return new Map<string, string>();
    const names = await identity.guestNames(userIds);
    for (const id of userIds) {
      const name = names.get(id.toString());
      if (typeof name !== 'string' || !name.trim())
        throw new ServiceUnavailableException('Guest identity is unavailable');
    }
    return names;
  }
  async destination(cityId: Types.ObjectId, countryId: Types.ObjectId) {
    await required(this.referencePort, 'reference').validateDestination(
      cityId,
      countryId,
    );
  }
  async currency(code: string) {
    return required(this.referencePort, 'reference').currency(code);
  }
  async photos(ids: readonly string[], actor: Actor) {
    return required(this.media, 'media').resolvePhotos(ids, actor);
  }
  async summaries(ids: readonly Types.ObjectId[]) {
    const raw = await required(this.reviews, 'reviews').summaries(ids),
      result = new Map<string, ReviewSummary>();
    for (const id of ids) {
      const value = raw.get(id.toString());
      if (
        !value ||
        !Number.isSafeInteger(value.count) ||
        value.count < 0 ||
        (value.count === 0
          ? value.average !== null
          : typeof value.average !== 'number' ||
            !Number.isFinite(value.average) ||
            value.average < 1 ||
            value.average > 5)
      )
        throw new ServiceUnavailableException(
          'Hotel review summary is unavailable',
        );
      result.set(id.toString(), { average: value.average, count: value.count });
    }
    return result;
  }
  async reviewList(id: Types.ObjectId, page: number, limit: number) {
    return required(this.reviews, 'reviews').list(id, page, limit);
  }
  async deliver(action: BookingAction) {
    const notification = action.kind.endsWith('notification');
    await required(
      notification ? this.notificationsPort : this.paymentsPort,
      notification ? 'notifications' : 'payments',
    ).deliver(action);
  }
  readiness() {
    return {
      identity: !!this.identityPort,
      reference: !!this.referencePort,
      media: !!this.media,
      reviews: !!this.reviews,
      payments: !!this.paymentsPort,
      notifications: !!this.notificationsPort,
    } as const;
  }
}
