import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Types } from 'mongoose';
import type { Type } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { AuthUser } from '../../auth/auth.types';
import { ModeratorAssignmentsService } from '../../admin/moderator-assignments.service';
import { UsersService } from '../../users/users.service';
import { ReferenceLookupService } from '../../reference/reference-lookup.service';
import { CurrencyService } from '../../reference/currency.service';
import { BookingPaymentsReceiver } from '../../payments/receivers/booking-payments.receiver';
import { BookingNotificationsReceiver } from '../../notifications/receivers/booking-notifications.receiver';
import { ProviderType } from '../../enums/provider-type.enum';
import { Role } from '../../enums/role.enum';
import type {
  Actor,
  ActionPort,
  IdentityPort,
  ReferencePort,
} from '../hotel-dependencies';
import type { BookingAction } from '../../hotel-bookings/schemas/hotel-booking.schema';

/**
 * Looks a provider up when first used, not at start-up: auth needs users, users need
 * hotel bookings, hotel bookings need these ports, so injecting would loop. A provider
 * missing from the host app fails closed with 503, as the null ports did.
 */
@Injectable()
class LazyProviders {
  constructor(private readonly moduleRef: ModuleRef) {}
  get<T>(token: Type<T>, name: string): T {
    try {
      return this.moduleRef.get(token, { strict: false });
    } catch {
      throw new ServiceUnavailableException(
        'Hotel integration unavailable: ' + name,
      );
    }
  }
}

const HOTEL_ROLES: Partial<Record<Role, Actor['role']>> = {
  [Role.TRAVELER]: 'traveler',
  [Role.HOTEL_MODERATOR]: 'hotel_moderator',
  [Role.ADMIN]: 'admin',
};

@Injectable()
export class IdentityAdapter implements IdentityPort {
  constructor(private readonly providers: LazyProviders) {}

  async authenticate(context: ExecutionContext): Promise<Actor> {
    const guard = this.providers.get(JwtAuthGuard, 'identity');
    if (!(await guard.canActivate(context)))
      throw new UnauthorizedException('Authentication required');
    const user = context
      .switchToHttp()
      .getRequest<{ user?: AuthUser }>().user;
    if (!user || !/^[a-f\d]{24}$/i.test(user.userId))
      throw new UnauthorizedException('Invalid authenticated user');
    const role = HOTEL_ROLES[user.role];
    if (!role)
      throw new ForbiddenException(
        'This account cannot access hotel operations',
      );
    return {
      userId: new Types.ObjectId(user.userId),
      role,
      emailVerified: user.emailVerified,
    };
  }

  async assertHotelAssignment(
    actor: Actor,
    hotelId: Types.ObjectId,
  ): Promise<void> {
    const assigned = await this.providers
      .get(ModeratorAssignmentsService, 'identity')
      .isAssigned(
        actor.userId.toString(),
        ProviderType.HOTEL,
        hotelId.toString(),
      );
    if (!assigned)
      throw new ForbiddenException('You can only manage your assigned hotel');
  }

  async guestNames(userIds: readonly Types.ObjectId[]) {
    const users = this.providers.get(UsersService, 'identity');
    const names = new Map<string, string>();
    await Promise.all(
      userIds.map(async (id) => {
        const user = await users.findById(id.toString());
        names.set(id.toString(), user.name);
      }),
    );
    return names;
  }
}

@Injectable()
export class ReferenceAdapter implements ReferencePort {
  constructor(private readonly providers: LazyProviders) {}
  validateDestination(cityId: Types.ObjectId, countryId: Types.ObjectId) {
    return this.providers
      .get(ReferenceLookupService, 'reference')
      .validateDestination(cityId, countryId);
  }
  currency(code: string) {
    return this.providers.get(CurrencyService, 'reference').currency(code);
  }
}

@Injectable()
export class PaymentsAdapter implements ActionPort {
  constructor(private readonly providers: LazyProviders) {}
  deliver(action: BookingAction) {
    return this.providers
      .get(BookingPaymentsReceiver, 'payments')
      .deliver(action);
  }
}

@Injectable()
export class NotificationsAdapter implements ActionPort {
  constructor(private readonly providers: LazyProviders) {}
  deliver(action: BookingAction) {
    return this.providers
      .get(BookingNotificationsReceiver, 'notifications')
      .deliver(action);
  }
}

export const PLATFORM_ADAPTERS = [
  LazyProviders,
  IdentityAdapter,
  ReferenceAdapter,
  PaymentsAdapter,
  NotificationsAdapter,
];
