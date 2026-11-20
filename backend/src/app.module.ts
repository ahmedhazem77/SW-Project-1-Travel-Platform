
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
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
    AuditModule,
    AdminModule,

    AirlinesModule,

    FlightsModule,

    FlightBookingsModule,

    HotelsModule,

    RoomsModule,

    HotelBookingsModule,

    PaymentsModule,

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
  providers: [AppService],
})
export class AppModule {}

