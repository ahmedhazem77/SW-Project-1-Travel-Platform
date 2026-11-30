import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Report, ReportSchema } from './schemas/report.schema';

/**
 * Registers ONLY the Report model. Imported by every module whose content can be
 * reported (blog, comments via blog, reviews), so deleting content can close its
 * pending reports in the same transaction, without those modules importing
 * ReportsModule (which imports them: that would be circular).
 */
@Module({
  imports: [MongooseModule.forFeature([{ name: Report.name, schema: ReportSchema }])],
  exports: [MongooseModule],
})
export class ReportModelModule {}
