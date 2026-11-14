import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BlogModule } from '../blog/blog.module';
import { CommentsModule } from '../comments/comments.module';
import { MediaModule } from '../media/media.module';
import { ReviewsModule } from '../reviews/reviews.module';
import { AuditLogger, ModerationAuditLog, ModerationAuditLogSchema, MongoAuditLogger } from './audit/audit-logger';
import { ModerationService } from './moderation.service';
import { LoggingNotificationSender, NotificationSender } from './notifications/notification-sender';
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
    MongooseModule.forFeature([{ name: ModerationAuditLog.name, schema: ModerationAuditLogSchema }]),
  ],
  controllers: [ReportsController],
  providers: [
    ReportsService,
    ModerationService,
    // TODO: integrate with Member 1 (audit log) and Member 4 (notifications):
    // swap these two bindings for adapters around their services.
    { provide: AuditLogger, useClass: MongoAuditLogger },
    { provide: NotificationSender, useClass: LoggingNotificationSender },
  ],
  exports: [ModerationService, ReportsService],
})
export class ReportsModule {}
