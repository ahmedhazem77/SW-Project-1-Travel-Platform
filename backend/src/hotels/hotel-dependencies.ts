import {
  Inject,
  Injectable,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Types } from 'mongoose';
import type { Request } from 'express';
import type { BookingAction } from '../hotel-bookings/schemas/hotel-booking.schema';
export interface Actor {
  userId: Types.ObjectId;
  role: 'traveler' | 'hotel_moderator' | 'admin';
}
export interface IdentityPort {
  authenticate(request: Request): Promise<Actor>;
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
    private readonly moduleRef: ModuleRef,
  ) {}
  // Payments and notifications are bound by the module that wires the app and
  // looked up on first use, so hosts without Stripe (tests, blog) don't need
  // it. A missing binding fails closed with 503.
  private port(token: symbol): ActionPort | null {
    try {
      return this.moduleRef.get<ActionPort | null>(token, { strict: false });
    } catch {
      return null;
    }
  }
  private get payments() {
    return this.port(HOTEL_PAYMENTS);
  }
  private get notifications() {
    return this.port(HOTEL_NOTIFICATIONS);
  }
  async authenticate(request: Request): Promise<Actor> {
    const actor = await required(this.identity, 'identity').authenticate(
      request,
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
    await required(this.identity, 'identity').assertHotelAssignment(
      actor,
      hotelId,
    );
  }
  async guestNames(userIds: readonly Types.ObjectId[]) {
    const identity = required(this.identity, 'identity');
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
    await required(this.reference, 'reference').validateDestination(
      cityId,
      countryId,
    );
  }
  async currency(code: string) {
    return required(this.reference, 'reference').currency(code);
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
      notification ? this.notifications : this.payments,
      notification ? 'notifications' : 'payments',
    ).deliver(action);
  }
  readiness() {
    return {
      identity: !!this.identity,
      reference: !!this.reference,
      media: !!this.media,
      reviews: !!this.reviews,
      payments: !!this.payments,
      notifications: !!this.notifications,
    } as const;
  }
}
