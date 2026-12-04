import { Module } from '@nestjs/common';
import { NotificationsModule } from '../../notifications/notifications.module';
import { CommunityNotificationsSender } from '../../notifications/receivers/community-notifications.sender';
import { NotificationSender } from './notification-sender';

/**
 * One NotificationSender for comments (new comment on your post) and
 * moderation. Its own module so CommentsModule and ReportsModule can both use
 * it without importing each other. Delivered by Member 4's NotificationsService.
 */
@Module({
  imports: [NotificationsModule],
  providers: [{ provide: NotificationSender, useExisting: CommunityNotificationsSender }],
  exports: [NotificationSender],
})
export class NotificationSenderModule {}
