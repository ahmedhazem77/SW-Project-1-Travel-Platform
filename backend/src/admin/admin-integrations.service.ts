import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { AirlinesService } from '../airlines/airlines.service';
import { AirlineStatus } from '../airlines/schemas/airline.schema';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import { HotelsService } from '../hotels/hotels.service';
import {
  NotificationType,
} from '../notifications/schemas/notification.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { AdminModerationAdapter } from '../reports/admin-moderation.adapter';
import { BookingType } from './enums/booking-type.enum';
import { ProviderType } from '../enums/provider-type.enum';
import { ContentType } from './enums/content-type.enum';
import { ReportAction } from './enums/report-action.enum';
import { QueryBookingsDto } from './dto/query-bookings.dto';
import { QueryReportsDto } from './dto/query-reports.dto';

export type ProviderStatus = 'active' | 'inactive';

/** Every call from the admin module into another member's code lives here. */
@Injectable()
export class AdminIntegrationsService {
  constructor(
    private readonly airlines: AirlinesService,
    private readonly hotels: HotelsService,
    private readonly flightBookings: FlightBookingsService,
    private readonly hotelBookings: HotelBookingsService,
    private readonly notifications: NotificationsService,
    private readonly moderation: AdminModerationAdapter,
  ) {}

  async providerExists(type: ProviderType, providerId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(providerId)) return false;
    if (type === ProviderType.HOTEL) {
      return this.hotels.exists(new Types.ObjectId(providerId));
    }
    try {
      await this.airlines.findById(providerId);
      return true;
    } catch {
      return false;
    }
  }

  async setProviderStatus(
    type: ProviderType,
    providerId: string,
    status: ProviderStatus,
    adminId: string,
  ): Promise<void> {
    if (type === ProviderType.HOTEL) {
      await this.hotels.setProviderState(
        { userId: new Types.ObjectId(adminId), role: 'admin' },
        new Types.ObjectId(providerId),
        status === 'active',
      );
      return;
    }
    await this.airlines.setStatus(
      providerId,
      status === 'active' ? AirlineStatus.ACTIVE : AirlineStatus.INACTIVE,
    );
  }

  /** ACC-17: one type, or both side by side when no type is given. */
  async listBookings(query: QueryBookingsDto): Promise<unknown> {
    const opts = { ...query, limit: 10 };
    if (query.type === BookingType.FLIGHT) return this.flightBookings.listForAdmin(opts);
    if (query.type === BookingType.HOTEL) return this.hotelBookings.listForAdmin(opts);
    const [flights, hotels] = await Promise.all([
      this.flightBookings.listForAdmin(opts),
      this.hotelBookings.listForAdmin(opts),
    ]);
    return { flights, hotels };
  }

  /** Creates the notification; fails loudly rather than reporting a delivery that did not happen. */
  async notify(
    userId: string,
    type: string,
    title: string,
    message: string,
  ): Promise<void> {
    const kind = type.toUpperCase() as NotificationType;
    if (!(Object.values(NotificationType) as string[]).includes(kind)) {
      throw new BadRequestException(`Unknown notification type: ${type}`);
    }
    await this.notifications.create({ userId, type: kind, title, message });
  }

  listReports(query: QueryReportsDto): Promise<unknown> {
    return this.moderation.listReports(query);
  }

  async resolveReport(
    reportId: string,
    action: ReportAction,
    adminId: string,
  ): Promise<{ targetType: ContentType; targetId: string }> {
    const { targetType, targetId } = await this.moderation.resolveReport(reportId, action, adminId);
    return { targetType: targetType as ContentType, targetId };
  }

  async hideContent(type: ContentType, id: string, adminId: string): Promise<void> {
    this.assertModeratable(type);
    await this.moderation.hideContent(type, id, adminId);
  }

  async deleteContent(type: ContentType, id: string, adminId: string): Promise<void> {
    this.assertModeratable(type);
    await this.moderation.deleteContent(type, id, adminId);
  }

  /** Itineraries are Member 5's and have no moderation hook: refuse rather than pretend. */
  private assertModeratable(type: ContentType): void {
    if (type === ContentType.ITINERARY) {
      throw new BadRequestException('Itinerary content cannot be moderated yet');
    }
  }
}
