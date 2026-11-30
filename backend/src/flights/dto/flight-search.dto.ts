import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { PageMetaDto, PaginationQueryDto } from './pagination.dto';
import { AirportResponseDto, FlightAirlineDto } from './flight.dto';
import { CabinClass } from '../schemas/flight.schema';

export enum TripType {
  ONE_WAY = 'one_way',
  ROUND_TRIP = 'round_trip',
}

export enum FlightSortBy {
  PRICE = 'price',
  DURATION = 'duration',
  DEPARTURE_TIME = 'departure_time',
}

export enum SortOrder {
  ASC = 'asc',
  DESC = 'desc',
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Itineraries (Member 5) call FlightSearchService.search with this same shape.
export class FlightSearchQueryDto extends PaginationQueryDto {
  @ApiProperty({ example: 'CAI', description: 'Airport id or IATA code' })
  @IsString()
  @IsNotEmpty()
  origin: string;

  @ApiProperty({ example: 'LHR', description: 'Airport id or IATA code' })
  @IsString()
  @IsNotEmpty()
  destination: string;

  @ApiPropertyOptional({ enum: TripType, default: TripType.ONE_WAY })
  @IsOptional()
  @IsEnum(TripType)
  tripType: TripType = TripType.ONE_WAY;

  @ApiProperty({ example: '2026-12-20', description: 'Local date at the origin airport' })
  @Matches(DATE, { message: 'departureDate must be YYYY-MM-DD' })
  departureDate: string;

  @ApiPropertyOptional({ example: '2026-12-27', description: 'Required for round_trip. Local date at the destination airport.' })
  @ValidateIf((o: FlightSearchQueryDto) => o.tripType === TripType.ROUND_TRIP || o.returnDate !== undefined)
  @Matches(DATE, { message: 'returnDate must be YYYY-MM-DD' })
  returnDate?: string;

  @ApiPropertyOptional({ default: 1, description: 'Age 12 and over' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  adults: number = 1;

  @ApiPropertyOptional({ default: 0, description: 'Age 2 to 11, takes a seat' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  children: number = 0;

  @ApiPropertyOptional({ default: 0, description: 'Under 2, no seat, pays 10% of the fare. Not more than adults.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  infants: number = 0;

  @ApiPropertyOptional({ enum: CabinClass, description: 'Only show this cabin' })
  @IsOptional()
  @IsEnum(CabinClass)
  cabinClass?: CabinClass;

  @ApiPropertyOptional({ description: 'Lowest total price for all passengers, minor units, inclusive' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ description: 'Highest total price for all passengers, minor units, inclusive' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ enum: FlightSortBy, default: FlightSortBy.PRICE })
  @IsOptional()
  @IsEnum(FlightSortBy)
  sortBy: FlightSortBy = FlightSortBy.PRICE;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.ASC })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder: SortOrder = SortOrder.ASC;
}

export class SearchCabinDto {
  @ApiProperty({ enum: CabinClass }) cabinClass: CabinClass;
  @ApiProperty() availableSeats: number;
  @ApiProperty({ description: 'Fare per adult or child' }) priceMinor: number;
  @ApiProperty({ description: 'Price for all requested passengers' }) totalPriceMinor: number;
  @ApiProperty() freeBags: number;
  @ApiProperty() maxBagKg: number;
}

export class FlightSearchItemDto {
  @ApiProperty() flightId: string;
  @ApiProperty({ type: FlightAirlineDto }) airline: FlightAirlineDto;
  @ApiProperty() flightNumber: string;
  @ApiProperty({ type: AirportResponseDto }) origin: AirportResponseDto;
  @ApiProperty({ type: AirportResponseDto }) destination: AirportResponseDto;
  @ApiProperty() departureUtc: Date;
  @ApiProperty() arrivalUtc: Date;
  @ApiProperty() departureLocal: string;
  @ApiProperty() arrivalLocal: string;
  @ApiProperty() durationMinutes: number;
  @ApiProperty({ description: 'Cheapest matching cabin, all passengers' }) fromPriceMinor: number;
  @ApiProperty({ type: [SearchCabinDto], description: 'Cabins with enough seats that match the filters' })
  cabins: SearchCabinDto[];
}

export class FlightSearchLegDto {
  @ApiProperty({ type: [FlightSearchItemDto] }) items: FlightSearchItemDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}

export class FlightSearchResponseDto {
  @ApiProperty({ enum: TripType }) tripType: TripType;
  @ApiProperty({ type: FlightSearchLegDto }) outbound: FlightSearchLegDto;
  @ApiPropertyOptional({ type: FlightSearchLegDto }) inbound?: FlightSearchLegDto;
}
