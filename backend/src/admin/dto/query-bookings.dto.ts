import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { BookingType } from '../enums/booking-type.enum';

const BOOKING_STATUSES = [
  'pending_payment',
  'pending',
  'confirmed',
  'cancelled',
  'expired',
  'completed',
];

export class QueryBookingsDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ enum: BookingType })
  @IsOptional()
  @IsEnum(BookingType)
  type?: BookingType;

  @ApiPropertyOptional({
    enum: BOOKING_STATUSES,
    example: 'confirmed',
    description:
      'Flight statuses: pending_payment, confirmed, cancelled, expired. Hotel statuses: pending, confirmed, expired, cancelled, completed. A value not valid for the selected type is rejected with 400.',
  })
  @IsOptional()
  @IsIn(BOOKING_STATUSES)
  status?: string;

  @ApiPropertyOptional({ example: '2026-11-01' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsDateString()
  to?: string;
}
