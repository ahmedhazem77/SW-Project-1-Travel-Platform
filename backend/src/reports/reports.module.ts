import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BlogModule } from '../blog/blog.module';
import { CommentsModule } from '../comments/comments.module';
import { Itinerary, ItinerarySchema } from '../itineraries/schemas/itinerary.schema';
import { MediaModule } from '../media/media.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { AdminModerationAdapter } from './admin-moderation.adapter';
import { AdminAuditLogger } from '../admin/moderation-audit.logger';
import { AuditModule } from '../admin/audit.module';
import { AuditLogger, ModerationAuditLog, ModerationAuditLogSchema } from './audit/audit-logger';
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
    AuditModule,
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
    // Audit entries go to Member 1's admin audit log (AuditModule is global).
    // Notifications (Member 4) are bound in NotificationSenderModule.
    { provide: AuditLogger, useClass: AdminAuditLogger },
  ],
  exports: [ModerationService, AdminModerationAdapter, ReportsService],
})
export class ReportsModule {}
