import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AdminIntegrationsService } from './admin-integrations.service';
import { AnalyticsService } from './analytics.service';

import { AirlinesModule } from '../airlines/airlines.module';
import { FlightBookingsModule } from '../flight-bookings/flight-bookings.module';
import { HotelBookingsModule } from '../hotel-bookings/hotel-bookings.module';
import { HotelsModule } from '../hotels/hotels.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RefundsModule } from '../refunds/refunds.module';
import { ReportsModule } from '../reports/reports.module';

@Module({
  imports: [AirlinesModule, FlightBookingsModule, HotelsModule, HotelBookingsModule, NotificationsModule, ReportsModule, RefundsModule],
  controllers: [AdminController],
  providers: [AdminService, AdminIntegrationsService, AnalyticsService],
})
export class AdminModule {}
