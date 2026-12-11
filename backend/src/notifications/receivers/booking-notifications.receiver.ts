import { BadRequestException, Injectable } from '@nestjs/common';
import { NotificationsService } from '../notifications.service';
import { NotificationType } from '../schemas/notification.schema';
import {
  bookingTypeOf,
  IncomingBookingAction,
  ownerOf,
} from '../../payments/receivers/booking-action';

// Which notification each action kind becomes (GEN-01)
const KIND_TO_TYPE: Record<string, NotificationType> = {
  'confirmation-notification': NotificationType.BOOKING_CONFIRMED,
  'cancellation-notification': NotificationType.BOOKING_CANCELLED,
  'expiry-notification': NotificationType.BOOKING_EXPIRED,
  'schedule-change-notification': NotificationType.FLIGHT_SCHEDULE_CHANGED,
  'change-notification': NotificationType.FLIGHT_CHANGED,
};

/**
 * Receives notification "actions" from Members 2 and 3
 * (they bind it to FLIGHT_NOTIFICATIONS / HOTEL_NOTIFICATIONS)
 * and turns each one into an in-app notification.
 *
 * deliver() is safe to call many times with the same action:
 * the action id is saved as sourceKey, so only one notification is made.
 */
@Injectable()
export class BookingNotificationsReceiver {
  constructor(private readonly notifications: NotificationsService) {}

  async deliver(action: IncomingBookingAction): Promise<void> {
    const type = KIND_TO_TYPE[action.kind];
    const userId = ownerOf(action);
    if (!type)
      throw new BadRequestException(
        `Unknown notification kind: ${action.kind}`,
      );
    if (!userId) throw new BadRequestException('Action has no user id');

    const bookingType = bookingTypeOf(action);
    const what =
      bookingType === 'flight' ? 'flight booking' : 'hotel reservation';
    const ref = action.reference ? ` ${action.reference}` : '';

    const text: Record<NotificationType, [string, string]> = {
      [NotificationType.BOOKING_CONFIRMED]: [
        'Booking confirmed',
        `Your ${what}${ref} is confirmed.`,
      ],
      [NotificationType.BOOKING_CANCELLED]: [
        'Booking cancelled',
        `Your ${what}${ref} has been cancelled.`,
      ],
      [NotificationType.BOOKING_EXPIRED]: [
        'Booking expired',
        `Your ${what}${ref} expired because payment was not completed in time.`,
      ],
      [NotificationType.FLIGHT_SCHEDULE_CHANGED]: [
        'Flight schedule changed',
        `The schedule of your flight booking${ref} has changed. Please check the new times.`,
      ],
      [NotificationType.FLIGHT_CHANGED]: [
        'Flight changed',
        `Your flight booking${ref} has been moved to another flight. Check the new details.`,
      ],
    } as Record<NotificationType, [string, string]>;
    const [title, message] = text[type];

    await this.notifications.create({
      userId,
      type,
      title,
      message,
      data: {
        bookingType,
        bookingId: action.bookingId,
        reference: action.reference,
      },
      sourceKey: action.id, // never twice for the same action
    });
  }
}
