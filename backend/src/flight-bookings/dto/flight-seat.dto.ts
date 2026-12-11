import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, IsString, Matches, Max, Min, ValidateIf } from 'class-validator';
import { CabinClass } from '../../flights/schemas/flight.schema';

const SEAT = /^[1-9]\d{0,3}[A-Z]$/;

export class SeatRequestDto {
  @ApiProperty({ example: 0, description: 'Position in the passengers list. Infants have no seat.' })
  @IsInt()
  @Min(0)
  passengerIndex: number;

  @ApiProperty({ example: 0, description: '0 = outbound flight, 1 = return flight' })
  @IsInt()
  @Min(0)
  @Max(1)
  legIndex: number;

  @ApiProperty({ example: '12A' })
  @IsString()
  @Matches(SEAT, { message: 'seat must look like 12A' })
  seat: string;
}

export class ChooseSeatDto {
  @ApiProperty({ example: 0 })
  @IsInt()
  @Min(0)
  passengerIndex: number;

  @ApiPropertyOptional({ example: 0, default: 0, description: '0 = outbound flight, 1 = return flight' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1)
  legIndex: number = 0;

  @ApiProperty({ example: '12A', nullable: true, description: 'null gives the seat back' })
  @ValidateIf((o: ChooseSeatDto) => o.seat !== null)
  @IsString()
  @Matches(SEAT, { message: 'seat must look like 12A' })
  seat: string | null;
}

export class SeatMapQueryDto {
  @ApiProperty({ enum: CabinClass })
  @IsEnum(CabinClass)
  cabinClass: CabinClass;
}

export class SeatStatusDto {
  @ApiProperty({ example: '12A' }) seat: string;
  @ApiProperty({ enum: ['free', 'taken'] }) status: 'free' | 'taken';
}

export class SeatMapResponseDto {
  @ApiProperty() flightId: string;
  @ApiProperty({ enum: CabinClass }) cabinClass: CabinClass;
  @ApiProperty({ type: [String], example: ['A', 'B', 'C', 'D', 'E', 'F'], description: 'Seat letters left to right' })
  columns: string[];
  @ApiProperty({ type: [SeatStatusDto], description: 'Row by row, in order' }) seats: SeatStatusDto[];
}
