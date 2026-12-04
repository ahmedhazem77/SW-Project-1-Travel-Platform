import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, IsString, Matches, Min } from 'class-validator';
import { CabinClass } from '../../flights/schemas/flight.schema';

export class SeatMapQueryDto {
  @ApiProperty({ enum: CabinClass })
  @IsEnum(CabinClass)
  cabin: CabinClass;
}

export class SeatDto {
  @ApiProperty({ example: '12C' }) seat: string;
  @ApiProperty() taken: boolean;
}

export class SeatMapResponseDto {
  @ApiProperty() flightId: string;
  @ApiProperty({ enum: CabinClass }) cabin: CabinClass;
  @ApiProperty({ type: [SeatDto] }) seats: SeatDto[];
}

export class ChooseSeatDto {
  @ApiProperty({ example: 0, description: 'Index in the booking passengers list. Infants take no seat.' })
  @IsInt()
  @Min(0)
  passengerIndex: number;

  @ApiProperty({ example: '12C', description: 'Rows of A-F within the cabin capacity' })
  @IsString()
  @Matches(/^[1-9]\d{0,3}[A-F]$/, { message: 'seat must look like 12C' })
  seat: string;

  @ApiPropertyOptional({ example: 0, description: 'Leg of a round trip: 0 outbound (default), 1 return' })
  @IsOptional()
  @IsInt()
  @Min(0)
  legIndex?: number;
}

export class SeatAssignmentDto {
  @ApiProperty() passengerIndex: number;
  @ApiProperty() legIndex: number;
  @ApiProperty({ example: '12C' }) seat: string;
}

export class BookingSeatsResponseDto {
  @ApiProperty() bookingId: string;
  @ApiProperty({ type: [SeatAssignmentDto] }) seats: SeatAssignmentDto[];
}
