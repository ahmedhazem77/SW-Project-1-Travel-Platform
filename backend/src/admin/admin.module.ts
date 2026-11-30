import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AdminIntegrationsService } from './admin-integrations.service';

@Module({
  controllers: [AdminController],
  providers: [AdminService, AdminIntegrationsService],
})
export class AdminModule {}
