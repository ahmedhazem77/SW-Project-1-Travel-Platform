import { Module } from '@nestjs/common';
import { LoggingNotificationSender, NotificationSender } from './notification-sender';

/**
 * One NotificationSender for comments (new comment on your post) and
 * moderation. Its own module so CommentsModule and ReportsModule can both use
 * it without importing each other.
 */
@Module({
  providers: [
    // TODO: Member 4: swap for an adapter around their notifications service.
    { provide: NotificationSender, useClass: LoggingNotificationSender },
  ],
  exports: [NotificationSender],
})
export class NotificationSenderModule {}
