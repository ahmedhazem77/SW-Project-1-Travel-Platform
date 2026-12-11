import {
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { FactoryProvider } from '@nestjs/common';
import type { Request } from 'express';
import { Types } from 'mongoose';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthUser } from '../auth/auth.types';
import { ModeratorAssignmentsService } from '../admin/moderator-assignments.service';
import { ProviderType } from '../enums/provider-type.enum';
import { Role } from '../enums/role.enum';
import { UsersService } from '../users/users.service';
import { ReferenceLookupService } from '../reference/reference-lookup.service';
import { CurrencyService } from '../reference/currency.service';
import { BookingPaymentsReceiver } from '../payments/receivers/booking-payments.receiver';
import { BookingNotificationsReceiver } from '../notifications/receivers/booking-notifications.receiver';
import { HOTEL_RUNTIME_BINDINGS } from './hotel-dependencies';
import type { Actor, HotelRuntimeBindings } from './hotel-dependencies';

// Application composition only: do not import this provider into the hotel
// feature module. Reuse the owning services instead of duplicating their logic.
export const hotelRuntimeBindingsProvider: FactoryProvider<HotelRuntimeBindings> = {
  provide: HOTEL_RUNTIME_BINDINGS,
  inject: [
    JwtAuthGuard,
    ModeratorAssignmentsService,
    UsersService,
    ReferenceLookupService,
    CurrencyService,
    BookingPaymentsReceiver,
    BookingNotificationsReceiver,
  ],
  useFactory: (
    jwtGuard: JwtAuthGuard,
    assignments: ModeratorAssignmentsService,
    users: UsersService,
    reference: ReferenceLookupService,
    currencies: CurrencyService,
    payments: BookingPaymentsReceiver,
    notifications: BookingNotificationsReceiver,
  ): HotelRuntimeBindings => ({
    identity: {
      async authenticate(request, context): Promise<Actor> {
        if (!context || context.switchToHttp().getRequest<Request>() !== request) {
          throw new UnauthorizedException('Authentication context required');
        }
        if (!(await jwtGuard.canActivate(context))) {
          throw new UnauthorizedException('Authentication required');
        }
        const user = (request as Request & { user?: AuthUser }).user;
        if (!user || !/^[a-f\d]{24}$/i.test(user.userId)) {
          throw new UnauthorizedException('Invalid authenticated user');
        }
        const roles: Partial<Record<Role, Actor['role']>> = {
          [Role.TRAVELER]: 'traveler',
          [Role.HOTEL_MODERATOR]: 'hotel_moderator',
          [Role.ADMIN]: 'admin',
        };
        const role = roles[user.role];
        if (!role) {
          throw new ForbiddenException('This account cannot access hotel operations');
        }
        return { userId: new Types.ObjectId(user.userId), role };
      },
      async assertHotelAssignment(actor, hotelId): Promise<void> {
        if (actor.role !== 'hotel_moderator' || !(await assignments.isAssigned(
          actor.userId.toString(), ProviderType.HOTEL, hotelId.toString(),
        ))) {
          throw new ForbiddenException('You can only manage your assigned hotel');
        }
      },
      async guestNames(userIds) {
        const ids = [...new Set(userIds.map((id) => id.toString()))];
        try {
          const names = await Promise.all(ids.map(async (id) => {
            const user = await users.findById(id);
            return [id, user.name] as const;
          }));
          return new Map(names);
        } catch (error) {
          if (error instanceof NotFoundException) {
            throw new ServiceUnavailableException('Guest identity is unavailable');
          }
          throw error;
        }
      },
    },
    reference: {
      validateDestination: (cityId, countryId) => reference.validateDestination(cityId, countryId),
      currency: (code) => currencies.currency(code),
    },
    // The existing receivers accept hotel ownerId/amount and verify refund
    // payment ownership, booking type/id and currency before touching Stripe.
    payments,
    notifications,
  }),
};
