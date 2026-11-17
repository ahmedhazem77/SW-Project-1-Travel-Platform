import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { CabinClass, FlightStatus } from '../schemas/flight.schema';

// 2026-12-20T10:30, or with a UTC offset (2026-10-25T01:30+01:00) for the one
// hour a year when the clock shows the same time twice
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}([+-]\d{2}:\d{2})?$/;
const FLIGHT_NUMBER = /^[A-Za-z0-9]{2,3}\d{1,4}$/;

export class CreateFlightDto {
  @ApiProperty({ description: 'Airline this flight belongs to (must be your assigned airline)' })
  @IsMongoId()
  airlineId: string;

  @ApiProperty({ example: 'MS777' })
  @Matches(FLIGHT_NUMBER, { message: 'flightNumber must look like MS777' })
  flightNumber: string;

  @ApiProperty({ example: 'CAI', description: 'Origin airport id or IATA code' })
  @IsString()
  @IsNotEmpty()
  origin: string;

  @ApiProperty({ example: 'LHR', description: 'Destination airport id or IATA code' })
  @IsString()
  @IsNotEmpty()
  destination: string;

  @ApiProperty({ example: '2026-12-20T10:30', description: 'Local time at the origin airport. Add a UTC offset only if the clock shows that time twice.' })
  @Matches(LOCAL_DATE_TIME, { message: 'departureLocal must be YYYY-MM-DDTHH:mm, optionally with a UTC offset' })
  departureLocal: string;

  @ApiProperty({ example: '2026-12-20T14:45', description: 'Local time at the destination airport' })
  @Matches(LOCAL_DATE_TIME, { message: 'arrivalLocal must be YYYY-MM-DDTHH:mm, optionally with a UTC offset' })
  arrivalLocal: string;
}

// FLT-05: only the times can change, airports stay fixed
export class UpdateFlightDto {
  @ApiPropertyOptional({ example: '2026-12-20T11:30' })
  @IsOptional()
  @Matches(LOCAL_DATE_TIME, { message: 'departureLocal must be YYYY-MM-DDTHH:mm, optionally with a UTC offset' })
  departureLocal?: string;

  @ApiPropertyOptional({ example: '2026-12-20T15:45' })
  @IsOptional()
  @Matches(LOCAL_DATE_TIME, { message: 'arrivalLocal must be YYYY-MM-DDTHH:mm, optionally with a UTC offset' })
  arrivalLocal?: string;
}

export class CancelFlightDto {
  @ApiPropertyOptional({ example: 'Aircraft maintenance' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CreateCabinDto {
  @ApiProperty({ enum: CabinClass })
  @IsEnum(CabinClass)
  cabinClass: CabinClass;

  @ApiProperty({ example: 150, minimum: 1 })
  @IsInt()
  @Min(1)
  seats: number;

  @ApiProperty({ example: 25000, description: 'Fare per adult or child, minor units, above 0' })
  @IsInt()
  @Min(1)
  priceMinor: number;

  @ApiProperty({ example: 1, description: 'Free checked bags per passenger' })
  @IsInt()
  @Min(0)
  freeBags: number;

  @ApiProperty({ example: 23, description: 'Max weight of one bag in kg' })
  @IsInt()
  @Min(1)
  maxBagKg: number;
}

// Seat count can't go below what is already held or booked.
export class UpdateCabinDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  seats?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  priceMinor?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  freeBags?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  maxBagKg?: number;
}

export class AirportResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() iataCode: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional() city?: string;
  @ApiPropertyOptional() country?: string;
  @ApiProperty({ example: 'Africa/Cairo' }) timezone: string;
}

export class CabinResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: CabinClass }) cabinClass: CabinClass;
  @ApiProperty() totalSeats: number;
  @ApiProperty({ description: 'Seats still free to book' }) availableSeats: number;
  @ApiProperty() heldSeats: number;
  @ApiProperty() bookedSeats: number;
  @ApiProperty() priceMinor: number;
  @ApiProperty() freeBags: number;
  @ApiProperty() maxBagKg: number;
}

export class FlightAirlineDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() code: string;
  @ApiPropertyOptional() logoUrl?: string;
}

export class FlightPoliciesDto {
  @ApiProperty() baggageVersion: number;
  @ApiProperty() extraBagPriceMinor: number;
  @ApiProperty() maxExtraBags: number;
  @ApiProperty() cancellationVersion: number;
  @ApiProperty({ example: [{ daysBeforeDeparture: 7, refundPercent: 80 }] })
  cancellationTiers: { daysBeforeDeparture: number; refundPercent: number }[];
}

export class FlightResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ type: FlightAirlineDto }) airline: FlightAirlineDto;
  @ApiProperty() flightNumber: string;
  @ApiProperty({ type: AirportResponseDto }) origin: AirportResponseDto;
  @ApiProperty({ type: AirportResponseDto }) destination: AirportResponseDto;
  @ApiProperty() departureUtc: Date;
  @ApiProperty() arrivalUtc: Date;
  @ApiProperty({ example: '2026-12-20T10:30:00+02:00' }) departureLocal: string;
  @ApiProperty({ example: '2026-12-20T14:45:00+00:00' }) arrivalLocal: string;
  @ApiProperty() durationMinutes: number;
  @ApiProperty({ enum: FlightStatus }) status: FlightStatus;
  @ApiProperty({ type: [CabinResponseDto] }) cabins: CabinResponseDto[];
  @ApiProperty({ type: FlightPoliciesDto }) policies: FlightPoliciesDto;
}

export class FlightCancelResponseDto {
  @ApiProperty({ type: FlightResponseDto }) flight: FlightResponseDto;
  @ApiProperty({
    example: { holdsReleased: 1, pendingBookingsExpired: 2, confirmedBookingsCancelled: 3 },
  })
  affected: Record<string, number>;
}
