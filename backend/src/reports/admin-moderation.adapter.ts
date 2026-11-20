import { Injectable } from '@nestjs/common';
import type { Paginated } from '../common/pagination';
import type { ListReportsQueryDto, ReportDto } from './dto/report.dto';
import { ReportSort } from './dto/report.dto';
import { ModerationService } from './moderation.service';
import { ModerationAction, ReportStatus } from './reports.constants';

/** Report filter used by Member 1's GET /admin/reports (their QueryReportsDto). */
export type AdminReportStatus = 'open' | 'resolved';

export interface AdminReportsQuery {
  page?: number;
  status?: AdminReportStatus;
}

/** Member 1's admin list has a fixed page size. */
export const ADMIN_REPORTS_PAGE_SIZE = 10;

/** open = waiting for an admin; resolved = any final status. */
const STATUSES: Record<AdminReportStatus, ReportStatus[]> = {
  open: [ReportStatus.PENDING],
  resolved: [ReportStatus.DISMISSED, ReportStatus.ACTION_TAKEN, ReportStatus.CLOSED],
};

/**
 * The exact shape of Member 1's AdminIntegrationsService stubs (listReports,
 * resolveReport, hideContent, deleteContent), so each stub body is one call.
 * Types are plain strings because their ContentType / ReportAction enums live
 * in their module; values are checked here (400 on anything else, including
 * 'itinerary', which is Member 5's content).
 */
@Injectable()
export class AdminModerationAdapter {
  constructor(private readonly moderation: ModerationService) {}

  listReports(query: AdminReportsQuery = {}): Promise<Paginated<ReportDto>> {
    const status = query.status ?? 'open';
    const list: ListReportsQueryDto = {
      page: query.page ?? 1,
      limit: ADMIN_REPORTS_PAGE_SIZE,
      sort: ReportSort.NEWEST,
    };
    return this.moderation.listReports(list, STATUSES[status] ?? STATUSES.open);
  }

  /**
   * dismiss | hide | delete. Returns the reported content, for Member 1's audit
   * entry. targetType is one of ReportTargetType ('post' | 'comment' | 'review'),
   * typed as string so it can be cast to Member 1's ContentType.
   */
  async resolveReport(
    reportId: string,
    action: string,
    adminId: string,
  ): Promise<{ targetType: string; targetId: string }> {
    const report = await this.moderation.resolveReport(reportId, action as ModerationAction, adminId);
    return { targetType: report.targetType, targetId: report.targetId };
  }

  async hideContent(type: string, id: string, adminId: string): Promise<void> {
    await this.moderation.hideContent(type, id, adminId);
  }

  async deleteContent(type: string, id: string, adminId: string): Promise<void> {
    await this.moderation.deleteContent(type, id, adminId);
  }
}
