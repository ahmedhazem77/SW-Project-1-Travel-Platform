import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsMongoId,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { CabinClass } from '../../flights/schemas/flight.schema';
import { FlightHoldStatus } from '../schemas/flight-hold.schema';

export class HoldLegInputDto {
  @ApiProperty({ description: 'Flight id from the search results' })
  @IsMongoId()
  flightId: string;

  @ApiProperty({ enum: CabinClass })
  @IsEnum(CabinClass)
  cabinClass: CabinClass;
}

export class PassengerCountsInputDto {
  @ApiProperty({ example: 1, description: 'Age 12 and over, at least one' })
  @IsInt()
  @Min(1)
  @Max(100)
  adults: number;

  @ApiProperty({ example: 0, description: 'Age 2 to 11' })
  @IsInt()
  @Min(0)
  @Max(100)
  children: number;

  @ApiProperty({ example: 0, description: 'Under 2, no seat, not more than adults' })
  @IsInt()
  @Min(0)
  @Max(100)
  infants: number;
}

export class CreateHoldDto {
  @ApiProperty({
    type: [HoldLegInputDto],
    description: 'One flight for one-way. For a round trip: the outbound flight, then the return flight.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => HoldLegInputDto)
  legs: HoldLegInputDto[];

  @ApiProperty({ type: PassengerCountsInputDto })
  @ValidateNested()
  @Type(() => PassengerCountsInputDto)
  passengers: PassengerCountsInputDto;

  @ApiProperty({
    example: 'a3f1c2d4-5b6e-4789-9abc-def012345678',
    description: 'Made up by the client. Sending the same key again returns the same hold.',
  })
  @Matches(/^[A-Za-z0-9_-]{8,64}$/, { message: 'idempotencyKey must be 8-64 letters, digits, - or _' })
  idempotencyKey: string;
}

export class HoldLegResponseDto {
  @ApiProperty() flightId: string;
  @ApiProperty({ enum: CabinClass }) cabinClass: CabinClass;
  @ApiProperty() seats: number;
  @ApiProperty() priceMinor: number;
  @ApiProperty() fareMinor: number;
}

export class HoldResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: FlightHoldStatus }) status: FlightHoldStatus;
  @ApiProperty({ description: 'Seats go back to the pool after this time' }) expiresAt: Date;
  @ApiProperty({ type: [HoldLegResponseDto] }) legs: HoldLegResponseDto[];
  @ApiProperty({ type: PassengerCountsInputDto }) passengers: PassengerCountsInputDto;
  @ApiProperty({ description: 'Fare for all legs and passengers, before extra baggage' }) fareTotalMinor: number;
  @ApiProperty() currency: string;
  @ApiPropertyOptional() bookingId?: string;
}
