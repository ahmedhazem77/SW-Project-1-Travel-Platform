import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { UsersService } from '../users/users.service';
import { MailService } from './mail.service';
import {
  Notification,
  NotificationDocument,
  NotificationType,
} from './schemas/notification.schema';

const PAGE_SIZE = 10; // GEN-05

// What other modules pass when they want to notify a user
export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  // Optional unique key: the same key never creates a second notification
  sourceKey?: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    private readonly usersService: UsersService,
    private readonly mailService: MailService,
  ) {}

  // GEN-01-B: email copy of a notification. Fire-and-forget so SMTP latency
  // never delays the API; never fails the notification itself.
  private emailUsers(userIds: string[], title: string, message: string) {
    for (const id of userIds) {
      void (async () => {
        const user = await this.usersService.findById(id);
        if (user?.email) await this.mailService.send(user.email, title, message);
      })().catch((err: Error) =>
        this.logger.warn(`Notification email not sent: ${err.message}`),
      );
    }
  }

  /**
   * Creates one notification.
   * Other members call this, e.g. after a booking is confirmed.
   */
  async create(input: CreateNotificationInput): Promise<NotificationDocument> {
    if (!isValidObjectId(input.userId)) {
      throw new BadRequestException('Invalid user id');
    }
    try {
      const created = await this.notificationModel.create({
        ...input,
        userId: new Types.ObjectId(input.userId),
      });
      this.emailUsers([input.userId], input.title, input.message);
      return created;
    } catch (err) {
      // 11000 = duplicate sourceKey -> this action was already handled
      if ((err as { code?: number }).code === 11000 && input.sourceKey) {
        const existing = await this.notificationModel.findOne({
          sourceKey: input.sourceKey,
        });
        if (existing) return existing;
      }
      if ((err as { code?: number }).code === 11000) {
        throw new ConflictException('Duplicate notification');
      }
      throw err;
    }
  }

  /**
   * Sends the same notification to many users at once,
   * e.g. all passengers of a cancelled flight (FLT-06).
   */
  async createForMany(
    userIds: string[],
    input: Omit<CreateNotificationInput, 'userId'>,
  ): Promise<number> {
    const validIds = [...new Set(userIds)].filter((id) => isValidObjectId(id));
    if (validIds.length === 0) return 0;

    // With a sourceKey each recipient gets the key `${sourceKey}:${userId}`,
    // so repeating the same action never notifies anyone twice.
    const { sourceKey } = input;
    let recipients = validIds;
    if (sourceKey) {
      const taken = await this.notificationModel
        .find({ sourceKey: { $in: validIds.map((id) => `${sourceKey}:${id}`) } })
        .select('sourceKey')
        .lean();
      const done = new Set(taken.map((n) => n.sourceKey));
      recipients = validIds.filter((id) => !done.has(`${sourceKey}:${id}`));
      if (recipients.length === 0) return 0;
    }

    const docs = recipients.map((id) => ({
      ...input,
      ...(sourceKey ? { sourceKey: `${sourceKey}:${id}` } : {}),
      userId: new Types.ObjectId(id),
    }));
    const created = await this.notificationModel.insertMany(docs);
    this.emailUsers(recipients, input.title, input.message);
    return created.length;
  }

  /** GET /api/notifications - the user's own notifications, newest first, 10 per page */
  async findMine(userId: string, page = 1, unreadOnly = false) {
    const filter: Record<string, unknown> = {
      userId: new Types.ObjectId(userId),
    };
    if (unreadOnly) filter.isRead = false;

    const [items, total] = await Promise.all([
      this.notificationModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .lean(),
      this.notificationModel.countDocuments(filter),
    ]);

    return {
      items,
      page,
      limit: PAGE_SIZE,
      total,
      totalPages: Math.ceil(total / PAGE_SIZE),
    };
  }

  /** GET /api/notifications/unread-count */
  async countUnread(userId: string) {
    const count = await this.notificationModel.countDocuments({
      userId: new Types.ObjectId(userId),
      isRead: false,
    });
    return { unreadCount: count };
  }

  /** PATCH /api/notifications/:id/read - only works on the user's OWN notification */
  async markAsRead(userId: string, notificationId: string) {
    if (!isValidObjectId(notificationId)) {
      throw new BadRequestException('Invalid notification id');
    }

    // Searching by BOTH _id and userId = ownership check.
    // Someone else's notification is treated as "not found".
    const updated = await this.notificationModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(notificationId),
          userId: new Types.ObjectId(userId),
        },
        { isRead: true, readAt: new Date() },
        { returnDocument: 'after' },
      )
      .lean();

    if (!updated) {
      throw new NotFoundException('Notification not found');
    }
    return updated;
  }

  /** PATCH /api/notifications/read-all */
  async markAllAsRead(userId: string) {
    const result = await this.notificationModel.updateMany(
      { userId: new Types.ObjectId(userId), isRead: false },
      { isRead: true, readAt: new Date() },
    );
    return { updated: result.modifiedCount };
  }
}
