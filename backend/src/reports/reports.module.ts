import { Module } from '@nestjs/common';
import { BlogModule } from '../blog/blog.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/**
 * Content reporting (GEN-09). The Report model is registered by BlogModule
 * (see blog.module.ts) and reused here.
 */
@Module({
  imports: [BlogModule],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
