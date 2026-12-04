import { Module } from '@nestjs/common';
import { BlogModule } from '../blog/blog.module';
import { CommentsModule } from '../comments/comments.module';
import { ItinerariesModule } from '../itineraries/itineraries.module';
import { MediaModule } from '../media/media.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { AdminModerationAdapter } from './admin-moderation.adapter';
import { AdminAuditLogger } from '../admin/moderation-audit.logger';
import { AuditLogger } from './audit/audit-logger';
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
    ItinerariesModule,
    MediaModule,
    NotificationSenderModule,
  ],
  controllers: [ReportsController],
  providers: [
    ReportsService,
    ModerationService,
    AdminModerationAdapter,
    // Audit entries go to Member 1's admin audit log (AuditModule is global).
    // Notifications are bound in NotificationSenderModule.
    { provide: AuditLogger, useClass: AdminAuditLogger },
  ],
  exports: [ModerationService, AdminModerationAdapter, ReportsService],
})
export class ReportsModule {}
