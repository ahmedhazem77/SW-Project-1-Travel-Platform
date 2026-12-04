import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BlogModule } from '../blog/blog.module';
import { CommentsModule } from '../comments/comments.module';
import { Itinerary, ItinerarySchema } from '../itineraries/schemas/itinerary.schema';
import { MediaModule } from '../media/media.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { AdminModerationAdapter } from './admin-moderation.adapter';
import { AuditLogger, ModerationAuditLog, ModerationAuditLogSchema, MongoAuditLogger } from './audit/audit-logger';
import { ModerationService } from './moderation.service';
import { NotificationSenderModule } from './notifications/notification-sender.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/**
 * Content reporting (GEN-09) and ModerationService for Member 1's admin
 * endpoints (GEN-10, GEN-07). The Report model is registered by BlogModule
 * (see blog.module.ts) and reused here.
 */
@Module({
  imports: [
    BlogModule,
    CommentsModule,
    ReviewsModule,
    MediaModule,
    NotificationSenderModule,
    MongooseModule.forFeature([
      { name: ModerationAuditLog.name, schema: ModerationAuditLogSchema },
      { name: Itinerary.name, schema: ItinerarySchema },
    ]),
  ],
  controllers: [ReportsController],
  providers: [
    ReportsService,
    ModerationService,
    AdminModerationAdapter,
    // TODO: integrate with Member 1 (audit log): swap for an adapter around their service.
    // Notifications (Member 4) are bound in NotificationSenderModule.
    { provide: AuditLogger, useClass: MongoAuditLogger },
  ],
  exports: [ModerationService, AdminModerationAdapter, ReportsService],
})
export class ReportsModule {}
