import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { ModuleRef } from '@nestjs/core';
import { AdminModerationAdapter } from '../reports/admin-moderation.adapter';
import { Types } from 'mongoose';

import { ProviderType } from '../enums/provider-type.enum';
import { ContentType } from './enums/content-type.enum';
import { ReportAction } from './enums/report-action.enum';
import { QueryBookingsDto } from './dto/query-bookings.dto';
import { QueryReportsDto } from './dto/query-reports.dto';

import { HotelsService } from '../hotels/hotels.service';
import { AirlinesService } from '../airlines/airlines.service';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import { readAdminBookings } from '../common/admin-booking-read';

import { AirlineStatus } from '../airlines/schemas/airline.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { UsersService } from '../users/users.service';
import { Role } from '../enums/role.enum';
import { ForbiddenException } from '@nestjs/common';

export type ProviderStatus = 'active' | 'inactive';

@Injectable()
export class AdminIntegrationsService {

  constructor(private readonly moduleRef: ModuleRef) {}

  async providerExists(
    type: ProviderType,
    providerId: string,
  ): Promise<boolean> {
    if (!/^[a-f\d]{24}$/i.test(providerId)) {
      return false;
    }

    switch (type) {
      case ProviderType.HOTEL: {
        const hotels = this.moduleRef.get(
          HotelsService,
          { strict: false },
        );

        return hotels.exists(
          new Types.ObjectId(providerId),
        );
      }

      case ProviderType.AIRLINE: {
        const airlines = this.moduleRef.get(
          AirlinesService,
          { strict: false },
        );

        try {
          await airlines.findById(providerId);
          return true;
        } catch (error) {
          if (error instanceof NotFoundException) {
            return false;
          }

          throw error;
        }
      }

      default:
        throw new BadRequestException(
          'Invalid provider type',
        );
    }
  }

  async setProviderStatus(
    type: ProviderType,
    providerId: string,
    status: ProviderStatus,
    adminId: string,
  ): Promise<void> {
    const users = this.moduleRef.get(
      UsersService,
      { strict: false },
    );

    const admin = await users.findById(adminId);

    if (admin.role !== Role.ADMIN) {
      throw new ForbiddenException('Admin required');
    }

    if (!(await this.providerExists(type, providerId))) {
      throw new NotFoundException('Provider not found');
    }

    switch (type) {
      case ProviderType.HOTEL: {
        const hotels = this.moduleRef.get(
          HotelsService,
          { strict: false },
        );

        await hotels.setProviderState(
          {
            userId: new Types.ObjectId(adminId),
            role: 'admin',
          },
          new Types.ObjectId(providerId),
          status === 'active',
        );

        return;
      }

      case ProviderType.AIRLINE: {
        const airlines = this.moduleRef.get(
          AirlinesService,
          { strict: false },
        );

        await airlines.setStatus(
          providerId,
          status === 'active'
            ? AirlineStatus.ACTIVE
            : AirlineStatus.INACTIVE,
        );

        return;
      }

      default:
        throw new BadRequestException('Invalid provider type');
    }
  }

  listProviders(type: ProviderType, q?: string) {
    return type === ProviderType.HOTEL
      ? this.moduleRef.get(HotelsService, { strict: false }).listNames(q)
      : this.moduleRef.get(AirlinesService, { strict: false }).listNames(q);
  }

  async listBookings(query: QueryBookingsDto) {
    const page = await readAdminBookings(query, [
      {
        type: 'flight',
        count: (filter) => this.moduleRef.get(FlightBookingsService, { strict: false }).countAdminBookings(filter),
        read: (filter, offset, limit) => this.moduleRef.get(FlightBookingsService, { strict: false }).readAdminBookings(filter, offset, limit),
      },
      {
        type: 'hotel',
        count: (filter) => this.moduleRef.get(HotelBookingsService, { strict: false }).countAdminBookings(filter),
        read: (filter, offset, limit) => this.moduleRef.get(HotelBookingsService, { strict: false }).readAdminBookings(filter, offset, limit),
      },
    ]);
    const contacts = await this.moduleRef
      .get(UsersService, { strict: false })
      .findContacts(page.items.map((b) => b.userId));
    return {
      ...page,
      items: page.items.map((b) => ({
        ...b,
        userName: contacts.get(b.userId)?.name ?? null,
        userEmail: contacts.get(b.userId)?.email ?? null,
      })),
    };
  }

  async notify(
    userId: string,
    type: string,
    title: string,
    message: string,
  ): Promise<void> {
    const types: Record<string, NotificationType> = {
      account_suspended: NotificationType.ACCOUNT_SUSPENDED,
      account_reactivated: NotificationType.ACCOUNT_REACTIVATED,
      provider_deactivated: NotificationType.PROVIDER_DEACTIVATED,
      provider_reactivated: NotificationType.PROVIDER_REACTIVATED,
    };

    const notificationType = types[type];

    if (!notificationType) {
      throw new BadRequestException('Invalid notification type');
    }

    const notifications = this.moduleRef.get(
      NotificationsService,
      { strict: false },
    );

    await notifications.create({
      userId,
      type: notificationType,
      title,
      message,
    });
  }

  listReports(query: QueryReportsDto) {
    return this.moduleRef.get(AdminModerationAdapter, { strict: false }).listReports(query);
  }

  async resolveReport(
    reportId: string,
    action: ReportAction,
    adminId: string,
  ): Promise<{ targetType: ContentType; targetId: string }> {
    const result = await this.moduleRef.get(AdminModerationAdapter, { strict: false })
      .resolveReport(reportId, action, adminId);
    return { targetType: result.targetType as ContentType, targetId: result.targetId };
  }

  async hideContent(type: ContentType, id: string, adminId: string): Promise<void> {
    await this.moduleRef.get(AdminModerationAdapter, { strict: false }).hideContent(type, id, adminId);
  }

  async deleteContent(type: ContentType, id: string, adminId: string): Promise<void> {
    await this.moduleRef.get(AdminModerationAdapter, { strict: false }).deleteContent(type, id, adminId);
  }
}