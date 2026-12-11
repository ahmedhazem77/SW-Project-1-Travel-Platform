import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional } from 'class-validator';

export class QueryAnalyticsDto {
  @ApiPropertyOptional({ example: '2026-11-01', description: 'Start of the period, by booking creation date (default: 30 days ago)' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-11', description: 'End of the period, inclusive (default: today)' })
  @IsOptional()
  @IsDateString()
  to?: string;
}
