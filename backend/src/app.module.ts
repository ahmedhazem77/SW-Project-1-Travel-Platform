
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { AccountBookingsModule } from './users/account-bookings.module';
import { AdminModule } from './admin/admin.module';
import { AuditModule } from './admin/audit.module';
import { AirlinesModule } from './airlines/airlines.module';
import { FlightsModule } from './flights/flights.module';
import { FlightBookingsModule } from './flight-bookings/flight-bookings.module';
import { HotelsModule } from './hotels/hotels.module';
import { RoomsModule } from './rooms/rooms.module';
import { HotelBookingsModule } from './hotel-bookings/hotel-bookings.module';
import { PaymentsModule } from './payments/payments.module';
import { RefundsModule } from './refunds/refunds.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ItinerariesModule } from './itineraries/itineraries.module';
import { ActivitiesModule } from './activities/activities.module';
import { BudgetsModule } from './budgets/budgets.module';
import { BlogModule } from './blog/blog.module';
import { CommentsModule } from './comments/comments.module';
import { ReportsModule } from './reports/reports.module';
import { MediaModule } from './media/media.module';
import { ReviewsModule } from './reviews/reviews.module';
import { TicketsModule } from './tickets/tickets.module';
import { ReferenceModule } from './reference/reference.module';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Types } from 'mongoose';

import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import type { AuthUser } from './auth/auth.types';

import { ModeratorAssignmentsService } from './admin/moderator-assignments.service';
import { ProviderType } from './enums/provider-type.enum';
import { Role } from './enums/role.enum';

import {
  FLIGHT_IDENTITY,
  FLIGHT_NOTIFICATIONS,
  FLIGHT_PAYMENTS,
} from './flights/flight-dependencies';
import { HOTEL_PAYMENTS } from './hotels/hotel-dependencies';
import { PaymentReceiversModule } from './payments/receivers/payment-receivers.module';
import { BookingPaymentsReceiver } from './payments/receivers/booking-payments.receiver';
import { BookingNotificationsReceiver } from './notifications/receivers/booking-notifications.receiver';
import type {
  FlightActor,
  FlightIdentityPort,
  FlightRole,
} from './flights/flight-dependencies';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        uri: configService.getOrThrow<string>('MONGODB_URI'),
        serverSelectionTimeoutMS: 5000,
      }),
    }),

    AuthModule,
    UsersModule,
    AccountBookingsModule,
    AuditModule,
    AdminModule,

    AirlinesModule,

    FlightsModule,

    FlightBookingsModule,

    HotelsModule,

    RoomsModule,

    HotelBookingsModule,

    PaymentsModule,

    // Member 4's receivers for the flight ports below. It imports no booking module.
    PaymentReceiversModule,

    RefundsModule,

    NotificationsModule,

    ItinerariesModule,

    ActivitiesModule,

    BudgetsModule,

    BlogModule,

    CommentsModule,

    ReportsModule,

    MediaModule,

    ReviewsModule,

    TicketsModule,

    ReferenceModule,
  ],
  controllers: [AppController],
  
providers: [
  AppService,
  // Flight ports for payments and notifications (integ/flights-payments). FlightDependencies
  // looks them up lazily, so they are bound here, next to FLIGHT_IDENTITY, and not in
  // FlightDependenciesModule: that module is loaded by every host that includes flights
  // (tickets, itineraries, test apps) and would drag Stripe's key requirement into all of them.
  { provide: FLIGHT_PAYMENTS, useExisting: BookingPaymentsReceiver },
  { provide: FLIGHT_NOTIFICATIONS, useExisting: BookingNotificationsReceiver },
  // Hotel payments (integ/hotels-payments); looked up lazily by HotelDependencies.
  { provide: HOTEL_PAYMENTS, useExisting: BookingPaymentsReceiver },
  {
    provide: FLIGHT_IDENTITY,
    inject: [JwtAuthGuard, ModeratorAssignmentsService],

    useFactory: (
      jwtGuard: JwtAuthGuard,
      assignments: ModeratorAssignmentsService,
    ): FlightIdentityPort => ({
      async authenticate(context): Promise<FlightActor> {
        const allowed = await jwtGuard.canActivate(context);

        if (!allowed) {
          throw new UnauthorizedException('Authentication required');
        }

        const request = context.switchToHttp().getRequest<{
          user?: AuthUser;
        }>();

        const user = request.user;

        if (!user || !/^[a-f\d]{24}$/i.test(user.userId)) {
          throw new UnauthorizedException('Invalid authenticated user');
        }

        const flightRoles: Partial<Record<Role, FlightRole>> = {
          [Role.TRAVELER]: 'traveler',
          [Role.AIRLINE_MODERATOR]: 'airline_moderator',
          [Role.ADMIN]: 'admin',
        };

        const role = flightRoles[user.role];

        if (!role) {
          throw new ForbiddenException(
            'This account cannot access flight operations',
          );
        }

        return {
          userId: new Types.ObjectId(user.userId),
          role,
        };
      },

      async assertAirlineAssignment(
        actor: FlightActor,
        airlineId: Types.ObjectId,
      ): Promise<void> {
        if (actor.role !== 'airline_moderator') {
          throw new ForbiddenException(
            'Airline moderator required',
          );
        }

        const assigned = await assignments.isAssigned(
          actor.userId.toString(),
          ProviderType.AIRLINE,
          airlineId.toString(),
        );

        if (!assigned) {
          throw new ForbiddenException(
            'You can only manage your assigned airline',
          );
        }
      },
    }),
  },
],

})
export class AppModule {}

