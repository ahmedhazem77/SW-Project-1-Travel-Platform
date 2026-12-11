import { Module } from '@nestjs/common';
import { NotificationSender } from './notification-sender';
import { NotificationsModule } from '../../notifications/notifications.module';
import { CommunityNotificationsSender } from '../../notifications/receivers/community-notifications.sender';

/**
 * One NotificationSender for comments (new comment on your post) and
 * moderation. Its own module so CommentsModule and ReportsModule can both use
 * it without importing each other.
 */
@Module({
  imports: [NotificationsModule],
  providers: [{ provide: NotificationSender, useExisting: CommunityNotificationsSender }],
  exports: [NotificationSender],
})
export class NotificationSenderModule {}