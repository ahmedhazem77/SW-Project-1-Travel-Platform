import { Injectable, Logger } from '@nestjs/common';
import { Types } from 'mongoose';
import { ModerationNotificationType } from '../reports.constants';

/**
 * Sends in-app notifications about moderation (content hidden/restored/deleted,
 * report resolved). Abstract class = DI token.
 *
 * TODO: Member 4. When their notifications service exists, bind
 * NotificationSender to an adapter that calls it (ReportsModule providers).
 */
export abstract class NotificationSender {
  abstract notify(
    userId: Types.ObjectId,
    type: ModerationNotificationType,
    data: Record<string, unknown>,
  ): Promise<void>;
}

/** TEMP implementation: only logs to the console. */
@Injectable()
export class LoggingNotificationSender extends NotificationSender {
  private readonly logger = new Logger('Notifications(TEMP)');

  async notify(
    userId: Types.ObjectId,
    type: ModerationNotificationType,
    data: Record<string, unknown>,
  ): Promise<void> {
    this.logger.log(`to=${userId.toString()} type=${type} data=${JSON.stringify(data)}`);
  }
}
