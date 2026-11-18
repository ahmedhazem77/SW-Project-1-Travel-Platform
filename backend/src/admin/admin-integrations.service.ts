import {
  Injectable,
  Logger,
  NotImplementedException,
} from '@nestjs/common';
import { ProviderType } from '../enums/provider-type.enum';
import { ContentType } from './enums/content-type.enum';
import { ReportAction } from './enums/report-action.enum';
import { QueryBookingsDto } from './dto/query-bookings.dto';
import { QueryReportsDto } from './dto/query-reports.dto';

export type ProviderStatus = 'active' | 'inactive';

/**
 * Every call from the admin module into another member's code lives here.
 * Fill each method from their services, then delete the throw / warn.
 */
@Injectable()
export class AdminIntegrationsService {
  private readonly logger = new Logger(AdminIntegrationsService.name);

  async providerExists(_type: ProviderType, _providerId: string): Promise<boolean> {
    throw new NotImplementedException('TODO(Member 2/3): providerExists');
  }

  async setProviderStatus(
    _type: ProviderType,
    _providerId: string,
    _status: ProviderStatus,
  ): Promise<void> {
    throw new NotImplementedException('TODO(Member 2/3): setProviderStatus');
  }

  async listBookings(_query: QueryBookingsDto): Promise<unknown> {
    throw new NotImplementedException('TODO(Member 2/3): listBookings');
  }

  async notify(
    _userId: string,
    type: string,
    title: string,
    message: string,
  ): Promise<void> {
    this.logger.warn(
      `TODO(Member 4): notify skipped (${type}: ${title} — ${message})`,
    );
  }

  async listReports(_query: QueryReportsDto): Promise<unknown> {
    throw new NotImplementedException('TODO(Member 6): listReports');
  }

  async resolveReport(
    _reportId: string,
    _action: ReportAction,
    _adminId: string,
  ): Promise<{ targetType: ContentType; targetId: string }> {
    throw new NotImplementedException('TODO(Member 6): resolveReport');
  }

  async hideContent(_type: ContentType, _id: string): Promise<void> {
    throw new NotImplementedException('TODO(Member 3/5/6): hideContent');
  }

  async deleteContent(_type: ContentType, _id: string): Promise<void> {
    throw new NotImplementedException('TODO(Member 3/5/6): deleteContent');
  }
}
