import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { ReportAction } from '../enums/report-action.enum';

export class ResolveReportDto {
  @ApiProperty({ enum: ReportAction })
  @IsEnum(ReportAction)
  action: ReportAction;
}
