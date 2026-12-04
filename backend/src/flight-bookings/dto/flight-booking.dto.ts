import { RefundStatus } from '../../refunds/schemas/refund.schema';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDate,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PageMetaDto, PaginationQueryDto } from '../../flights/dto/pagination.dto';
import { CabinClass } from '../../flights/schemas/flight.schema';
import { CancelledBy, FlightBookingStatus } from '../schemas/flight-booking.schema';
import { SeatAssignmentDto } from './seat.dto';

export class PassengerInputDto {
  @ApiProperty({ example: 'Sara Hassan' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  fullName: string;

  @ApiProperty({ example: '1995-04-12', description: 'Decides adult, child or infant on the departure date' })
  @Type(() => Date)
  @IsDate()
  dateOfBirth: Date;

  @ApiProperty({ example: 'A12345678', description: 'Passport or national ID number' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  documentNumber: string;
}

export class ExtraBaggageInputDto {
  @ApiProperty({ example: 0, description: 'Position in the passengers list' })
  @IsInt()
  @Min(0)
  passengerIndex: number;

  @ApiProperty({ example: 0, description: '0 = outbound flight, 1 = return flight' })
  @IsInt()
  @Min(0)
  @Max(1)
  legIndex: number;

  @ApiProperty({ example: 1, description: 'Extra bags. Each can weigh up to the cabin free allowance.' })
  @IsInt()
  @Min(0)
  extraBags: number;
}

export class CreateFlightBookingDto {
  @ApiProperty({ description: 'Active hold from POST /flight-bookings/hold' })
  @IsMongoId()
  holdId: string;

  @ApiProperty({ type: [PassengerInputDto], description: 'Must match the adult, child and infant counts of the hold' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PassengerInputDto)
  passengers: PassengerInputDto[];

  @ApiPropertyOptional({ type: [ExtraBaggageInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(400)
  @ValidateNested({ each: true })
  @Type(() => ExtraBaggageInputDto)
  baggage?: ExtraBaggageInputDto[];
}

export enum BookingGroup {
  UPCOMING = 'upcoming',
  PAST = 'past',
  CANCELLED = 'cancelled',
}

export class FlightBookingListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: BookingGroup })
  @IsOptional()
  @IsEnum(BookingGroup)
  group?: BookingGroup;
}

export class ModeratorBookingListQueryDto extends PaginationQueryDto {}

export class AirportSnapshotDto {
  @ApiProperty() airportId: string;
  @ApiProperty() iataCode: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional() city?: string;
  @ApiProperty() timezone: string;
}

export class LegPolicyDto {
  @ApiProperty() baggageVersion: number;
  @ApiProperty() cancellationVersion: number;
  @ApiProperty({ example: [{ daysBeforeDeparture: 7, refundPercent: 80 }] })
  cancellationTiers: { daysBeforeDeparture: number; refundPercent: number }[];
  @ApiProperty() freeBags: number;
  @ApiProperty() maxBagKg: number;
  @ApiProperty() extraBagPriceMinor: number;
  @ApiProperty() maxExtraBags: number;
}

export class BookingLegResponseDto {
  @ApiProperty() flightId: string;
  @ApiProperty() airlineName: string;
  @ApiProperty() airlineCode: string;
  @ApiProperty() flightNumber: string;
  @ApiProperty({ enum: CabinClass }) cabinClass: CabinClass;
  @ApiProperty() seats: number;
  @ApiProperty({ type: AirportSnapshotDto }) origin: AirportSnapshotDto;
  @ApiProperty({ type: AirportSnapshotDto }) destination: AirportSnapshotDto;
  @ApiProperty() departureUtc: Date;
  @ApiProperty() arrivalUtc: Date;
  @ApiProperty() departureLocal: string;
  @ApiProperty() arrivalLocal: string;
  @ApiProperty() fareMinor: number;
  @ApiProperty() baggageMinor: number;
  @ApiProperty({ type: LegPolicyDto }) policy: LegPolicyDto;
}

export class PassengerResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ['adult', 'child', 'infant'] }) type: 'adult' | 'child' | 'infant';
  @ApiProperty() fullName: string;
  @ApiProperty() dateOfBirth: Date;
  @ApiProperty() documentNumber: string;
}

export class ExtraBaggageResponseDto {
  @ApiProperty() passengerIndex: number;
  @ApiProperty() legIndex: number;
  @ApiProperty() extraBags: number;
  @ApiProperty() priceMinor: number;
}

export class AcceptedPolicyDto {
  @ApiProperty({ type: Date, nullable: true }) acceptedAt: Date | null;
  @ApiProperty({ type: [Number] }) baggageVersions: number[];
  @ApiProperty({ type: [Number] }) cancellationVersions: number[];
}

export class CancellationDto {
  @ApiProperty() cancelledAt: Date;
  @ApiProperty({ enum: CancelledBy }) cancelledBy: CancelledBy;
  @ApiProperty() refundPercent: number;
  @ApiProperty() refundAmountMinor: number;
}

export class RefundActionDto {
  @ApiProperty({ example: 'pending', description: 'pending until Payments accepted the refund request' })
  deliveryStatus: 'pending' | 'delivered';
}

export class FlightBookingResponseDto {
  @ApiPropertyOptional({ type: [SeatAssignmentDto], description: 'Chosen seats (single booking GET only)' })
  seats?: SeatAssignmentDto[];
  @ApiProperty() id: string;
  @ApiProperty() bookingReference: string;
  @ApiProperty({ enum: FlightBookingStatus }) status: FlightBookingStatus;
  @ApiProperty({ enum: ['one_way', 'round_trip'] }) tripType: 'one_way' | 'round_trip';
  @ApiProperty({ type: [BookingLegResponseDto] }) legs: BookingLegResponseDto[];
  @ApiProperty({ type: [PassengerResponseDto] }) passengers: PassengerResponseDto[];
  @ApiProperty({ type: [ExtraBaggageResponseDto] }) baggage: ExtraBaggageResponseDto[];
  @ApiProperty() fareTotalMinor: number;
  @ApiProperty() baggageTotalMinor: number;
  @ApiProperty() totalPriceMinor: number;
  @ApiProperty() currency: string;
  @ApiProperty({ description: 'Pay before this time or the booking expires' }) paymentDeadline: Date;
  @ApiProperty({ type: AcceptedPolicyDto }) acceptedPolicy: AcceptedPolicyDto;
  @ApiPropertyOptional() confirmedAt?: Date;
  @ApiPropertyOptional({ type: CancellationDto }) cancellation?: CancellationDto;
  @ApiPropertyOptional({ type: RefundActionDto }) refund?: RefundActionDto;
  @ApiPropertyOptional({ enum: RefundStatus, description: 'Status of the latest refund of this booking' }) refundStatus?: RefundStatus;
  @ApiProperty() createdAt: Date;
}

export class FlightBookingPageDto {
  @ApiProperty({ type: [FlightBookingResponseDto] }) items: FlightBookingResponseDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}

export class ChangeFlightDto {
  @ApiProperty({ description: 'The flight to move to: same route and cabin, one-way confirmed bookings only' })
  @IsMongoId()
  newFlightId: string;
}

export class CancellationQuoteDto {
  @ApiProperty() bookingId: string;
  @ApiProperty({ description: 'From the outbound flight tiers the user accepted' }) refundPercent: number;
  @ApiProperty() refundAmountMinor: number;
  @ApiProperty() currency: string;
}

// FLT-23: data for the e-ticket. Member 6 turns it into the PDF.
export class ETicketResponseDto {
  @ApiProperty() bookingReference: string;
  @ApiProperty({ type: [PassengerResponseDto] }) passengers: PassengerResponseDto[];
  @ApiProperty({ type: [BookingLegResponseDto] }) legs: BookingLegResponseDto[];
  @ApiProperty({ type: [ExtraBaggageResponseDto] }) baggage: ExtraBaggageResponseDto[];
  @ApiProperty() totalPriceMinor: number;
  @ApiProperty() currency: string;
  @ApiProperty() confirmedAt: Date;
  @ApiProperty({ type: [SeatAssignmentDto] }) seats: SeatAssignmentDto[];
}

export const MODERATOR_BOOKING_STATUSES = [
  FlightBookingStatus.CONFIRMED,
  FlightBookingStatus.COMPLETED,
  FlightBookingStatus.CANCELLED,
] as const;
export type ModeratorBookingStatus = (typeof MODERATOR_BOOKING_STATUSES)[number];

export class ModeratorBookingDto {
  @ApiProperty() bookingId: string;
  @ApiProperty() bookingReference: string;
  @ApiProperty({ type: [String] }) passengerNames: string[];
  @ApiProperty({ enum: CabinClass }) cabinClass: CabinClass;
  @ApiProperty() seats: number;
  @ApiProperty({ enum: MODERATOR_BOOKING_STATUSES })
  status: ModeratorBookingStatus;
}

export class SeatsRemainingDto {
  @ApiProperty({ enum: CabinClass }) cabinClass: CabinClass;
  @ApiProperty() availableSeats: number;
  @ApiProperty() heldSeats: number;
  @ApiProperty() bookedSeats: number;
}

export class ModeratorBookingsResponseDto {
  @ApiProperty({ type: [SeatsRemainingDto] }) seatsRemaining: SeatsRemainingDto[];
  @ApiProperty({ type: [ModeratorBookingDto] }) items: ModeratorBookingDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}
