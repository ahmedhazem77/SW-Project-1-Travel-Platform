import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import {
  Notification,
  NotificationDocument,
  NotificationType,
} from './schemas/notification.schema';
import { MailService } from '../mail/mail.service';
import { UsersService } from '../users/users.service';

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
  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    private readonly mail: MailService,
    private readonly users: UsersService,
  ) {}

  /** GEN-01-B: best-effort copy by email; failures never affect the in-app notification. */
  private async emailCopy(
    userIds: string[],
    title: string,
    message: string,
  ): Promise<void> {
    try {
      const contacts = await this.users.findContacts(userIds);
      await Promise.all(
        [...contacts.values()].map((c) => this.mail.send(c.email, title, `Hi ${c.name},\n\n${message}`)),
      );
    } catch {
      // swallowed on purpose: MailService already logs delivery errors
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
      void this.emailCopy([input.userId], input.title, input.message);
      return created;
    } catch (err) {
      // 11000 = duplicate sourceKey -> this action was already handled
      if ((err as { code?: number }).code === 11000 && input.sourceKey) {
        const existing = await this.notificationModel.findOne({
          sourceKey: input.sourceKey,
        });
        if (existing) return existing;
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

    const docs = validIds.map((id) => ({
      ...input,
      userId: new Types.ObjectId(id),
    }));
    const created = await this.notificationModel.insertMany(docs);
    void this.emailCopy(validIds, input.title, input.message);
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
