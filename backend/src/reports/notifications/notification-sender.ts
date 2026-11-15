import { Injectable, Logger } from '@nestjs/common';
import { Types } from 'mongoose';
import { ModerationNotificationType } from '../reports.constants';

/** In-app notifications sent by the blog (delivered by Member 4's service). */
export enum BlogNotificationType {
  /** Someone commented on your post. data: { postId, commentId, commenterId } */
  POST_COMMENTED = 'post_commented',
}

export type NotificationType = ModerationNotificationType | BlogNotificationType;

/**
 * Sends in-app notifications from Member 6's modules: moderation (content
 * hidden/restored/deleted, report resolved) and new comments on your post.
 * Abstract class = DI token, provided by NotificationSenderModule.
 *
 * TODO: Member 4. When their notifications service exists, bind
 * NotificationSender to an adapter that calls it (notification-sender.module.ts).
 */
export abstract class NotificationSender {
  abstract notify(userId: Types.ObjectId, type: NotificationType, data: Record<string, unknown>): Promise<void>;
}

/** TEMP implementation: only logs to the console. */
@Injectable()
export class LoggingNotificationSender extends NotificationSender {
  private readonly logger = new Logger('Notifications(TEMP)');

  async notify(userId: Types.ObjectId, type: NotificationType, data: Record<string, unknown>): Promise<void> {
    this.logger.log(`to=${userId.toString()} type=${type} data=${JSON.stringify(data)}`);
  }
}
