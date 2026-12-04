import { ApiProperty } from '@nestjs/swagger';
import { IsDateString } from 'class-validator';

export class QueryAnalyticsDto {
  @ApiProperty({ example: '2026-11-01', description: 'Start of the period (confirmation date, inclusive)' })
  @IsDateString()
  from!: string;

  @ApiProperty({ example: '2026-11-30T23:59:59Z', description: 'End of the period (inclusive)' })
  @IsDateString()
  to!: string;
}

export class ProviderRevenueDto {
  @ApiProperty({ description: 'Airline id (flights) or hotel id (hotels)' }) providerId!: string;
  @ApiProperty({ description: 'Bookings confirmed in the period' }) bookings!: number;
  @ApiProperty({ description: 'Gross revenue, minor units' }) grossMinor!: number;
  @ApiProperty({ description: 'Refunded to customers, minor units' }) refundedMinor!: number;
  @ApiProperty({ description: 'gross - refunded, minor units' }) netMinor!: number;
}

export class AnalyticsDto {
  @ApiProperty({ example: { from: '2026-11-01T00:00:00.000Z', to: '2026-11-30T23:59:59.000Z' } })
  period!: { from: string; to: string };
  @ApiProperty({ type: [ProviderRevenueDto], description: 'Per airline (first leg)' }) flights!: ProviderRevenueDto[];
  @ApiProperty({ type: [ProviderRevenueDto], description: 'Per hotel' }) hotels!: ProviderRevenueDto[];
}
