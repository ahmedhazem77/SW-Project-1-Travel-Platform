import type { ClientSession, Model } from 'mongoose';
import { Types } from 'mongoose';
import { ReportStatus, ReportTargetType } from './reports.constants';
import { Report } from './schemas/report.schema';

export interface ClosedReport {
  _id: Types.ObjectId;
  reporter: Types.ObjectId;
}

/**
 * Closes every PENDING report about the given content, inside `session`.
 * Used when content is deleted by its author (status = closed) and when an admin
 * hides/deletes content (status = action_taken). Returns the closed reports so
 * the caller can notify their reporters.
 */
export async function closePendingReports(
  reports: Model<Report>,
  targetType: ReportTargetType,
  targetIds: Types.ObjectId[],
  update: Partial<Pick<Report, 'status' | 'action' | 'closeReason' | 'resolvedBy' | 'resolutionNote'>>,
  session: ClientSession,
): Promise<ClosedReport[]> {
  if (!targetIds.length) return [];
  const pending = await reports
    .find(
      { targetType, targetId: { $in: targetIds }, status: ReportStatus.PENDING },
      { _id: 1, reporter: 1 },
    )
    .session(session)
    .lean<ClosedReport[]>();
  if (!pending.length) return [];

  await reports.updateMany(
    { _id: { $in: pending.map((r) => r._id) }, status: ReportStatus.PENDING },
    { $set: { ...update, resolvedAt: new Date() } },
    { session },
  );
  return pending;
}
