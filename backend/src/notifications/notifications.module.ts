import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Notification,
  NotificationSchema,
} from './schemas/notification.schema';
import { MailService } from './mail.service';
import { UsersModule } from '../users/users.module';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { BookingNotificationsReceiver } from './receivers/booking-notifications.receiver';
import { CommunityNotificationsSender } from './receivers/community-notifications.sender';

@Module({
  imports: [
    // Creates the "notifications" collection in MongoDB
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
    ]),
    UsersModule,
  ],
  controllers: [NotificationsController],
  providers: [NotificationsService, MailService, BookingNotificationsReceiver, CommunityNotificationsSender],
  // Other modules can use the service; Members 2 and 3 plug the receiver
  // into FLIGHT_NOTIFICATIONS / HOTEL_NOTIFICATIONS
  exports: [NotificationsService, MailService, BookingNotificationsReceiver, CommunityNotificationsSender],
})
export class NotificationsModule {}
