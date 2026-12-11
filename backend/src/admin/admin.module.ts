import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AdminIntegrationsService } from './admin-integrations.service';
import { AdminAnalyticsController } from './admin-analytics.controller';
import { AdminAnalyticsService } from './admin-analytics.service';

@Module({
  controllers: [AdminController, AdminAnalyticsController],
  providers: [AdminService, AdminIntegrationsService, AdminAnalyticsService],
})
export class AdminModule {}
