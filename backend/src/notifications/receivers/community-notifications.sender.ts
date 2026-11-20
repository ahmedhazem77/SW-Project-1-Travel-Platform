import { BadRequestException, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { NotificationsService } from '../notifications.service';
import { NotificationType } from '../schemas/notification.schema';

type Data = Record<string, unknown>;

// Member 6's type -> our type + the text the user sees
const COMMUNITY: Record<
  string,
  { type: NotificationType; title: string; message: (d: Data) => string }
> = {
  post_commented: {
    type: NotificationType.POST_COMMENTED,
    title: 'New comment',
    message: () => 'Someone commented on your post.',
  },
  content_hidden: {
    type: NotificationType.CONTENT_HIDDEN,
    title: 'Content hidden',
    message: (d) => `Your ${String(d.targetType ?? 'content')} was hidden by an administrator.`,
  },
  content_deleted: {
    type: NotificationType.CONTENT_DELETED,
    title: 'Content deleted',
    message: (d) => `Your ${String(d.targetType ?? 'content')} was deleted by an administrator.`,
  },
  content_restored: {
    type: NotificationType.CONTENT_RESTORED,
    title: 'Content restored',
    message: (d) => `Your ${String(d.targetType ?? 'content')} is visible again.`,
  },
  report_resolved: {
    type: NotificationType.REPORT_RESOLVED,
    title: 'Report resolved',
    message: (d) => `Your report was reviewed (action: ${String(d.action ?? 'resolved')}).`,
  },
};

/**
 * For Member 6 (blog & community).
 * Same shape as their NotificationSender: notify(userId, type, data).
 * Saves a real in-app notification the user can list (GEN-01).
 */
@Injectable()
export class CommunityNotificationsSender {
  constructor(private readonly notifications: NotificationsService) {}

  async notify(
    userId: string | Types.ObjectId,
    type: string,
    data: Data = {},
  ): Promise<void> {
    const entry = COMMUNITY[type];
    if (!entry) {
      throw new BadRequestException(`Unknown notification type: ${type}`);
    }
    await this.notifications.create({
      userId: String(userId),
      type: entry.type,
      title: entry.title,
      message: entry.message(data),
      data, // e.g. { postId, commentId } so the frontend can link to it
    });
  }
}