import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
} from '@nestjs/swagger';
import { BookingRefundDto } from '../../refunds/dto/booking-refund.dto';
import { ReviewDto } from '../../reviews/dto/review.dto';
import { TierDto } from './hotel.dto';
export class PhotoResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() url: string;
}
export class RatingResponseDto {
  @ApiProperty({ type: Number, nullable: true, example: 4.5 }) average:
    number | null;
  @ApiProperty({ minimum: 0 }) count: number;
}
export class RoomResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() hotelId: string;
  @ApiProperty() roomNumber: string;
  @ApiProperty() type: string;
  @ApiProperty() beds: number;
  @ApiProperty() occupancy: number;
  @ApiProperty({ description: 'Integer minor units' }) nightlyPrice: number;
  @ApiProperty() active: boolean;
  @ApiPropertyOptional({
    description: 'Integer minor units for the requested stay',
  })
  stayTotal?: number;
}
@ApiExtraModels(ReviewDto)
export class HotelResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() address: string;
  @ApiProperty() description: string;
  @ApiProperty() cityId: string;
  @ApiProperty() countryId: string;
  @ApiProperty({ type: [PhotoResponseDto] }) photos: PhotoResponseDto[];
  @ApiProperty() starClass: number;
  @ApiProperty({ type: [String] }) amenities: string[];
  @ApiProperty() timeZone: string;
  @ApiProperty() currency: string;
  @ApiProperty() active: boolean;
  @ApiProperty() checkInTime: string;
  @ApiProperty() checkOutTime: string;
  @ApiProperty({ type: [TierDto] }) tiers: TierDto[];
  @ApiProperty() policyVersion: number;
  @ApiPropertyOptional({ type: RatingResponseDto }) rating?: RatingResponseDto;
  @ApiPropertyOptional({
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: { $ref: getSchemaPath(ReviewDto) },
      },
      total: { type: 'number', example: 2 },
    },
    description:
      'First page of visible reviews from Member 6, newest first (ReviewDto items)',
  })
  reviews?: object;
  @ApiPropertyOptional({ type: [RoomResponseDto], description: 'First 10 dated rooms; use /hotels/{id}/rooms/available for further pages' }) rooms?: RoomResponseDto[];
  @ApiPropertyOptional() roomsTotal?: number;
}
export class ActionSummaryDto {
  @ApiProperty() id: string;
  @ApiProperty() kind: string;
  @ApiProperty({ enum: ['pending', 'delivered'] }) state: string;
  @ApiProperty() attempts: number;
  @ApiPropertyOptional() lastError?: string;
}
export class QuoteResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() bookingId: string;
  @ApiProperty() daysRemaining: number;
  @ApiProperty() refundPercent: number;
  @ApiProperty({ description: 'Integer minor units, rounded down' })
  refundAmount: number;
  @ApiProperty() total: number;
  @ApiProperty() currency: string;
  @ApiProperty({ enum: ['floor'] }) rounding: string;
  @ApiProperty() policyVersion: number;
}
export class RoomSnapshotResponseDto {
  @ApiProperty() roomId: string;
  @ApiProperty() roomNumber: string;
  @ApiProperty() type: string;
  @ApiProperty() beds: number;
  @ApiProperty() occupancy: number;
  @ApiProperty({ description: 'Integer minor units per night at purchase' })
  nightlyPrice: number;
  @ApiProperty() adults: number;
  @ApiProperty({ type: [Number], example: [8] }) childrenAges: number[];
}
export class BookingTermsResponseDto {
  @ApiProperty() hotelName: string;
  @ApiProperty() address: string;
  @ApiProperty({ example: 'Africa/Cairo', description: 'IANA time zone' })
  timeZone: string;
  @ApiProperty({ example: '14:00' }) checkInTime: string;
  @ApiProperty({ example: '12:00' }) checkOutTime: string;
  @ApiProperty({ type: [TierDto] }) tiers: TierDto[];
  @ApiProperty({ description: 'Accepted policy version' })
  policyVersion: number;
  @ApiProperty({ type: [RoomSnapshotResponseDto] })
  rooms: RoomSnapshotResponseDto[];
}
export class BookingResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() ownerId: string;
  @ApiProperty() hotelId: string;
  @ApiProperty({ type: [String] }) roomIds: string[];
  @ApiProperty({ format: 'date' }) checkIn: string;
  @ApiProperty({ format: 'date' }) checkOut: string;
  @ApiProperty() guestCount: number;
  @ApiProperty({ description: 'Integer minor units' }) total: number;
  @ApiProperty() currency: string;
  @ApiProperty({
    enum: ['pending', 'confirmed', 'expired', 'cancelled', 'completed'],
  })
  status: string;
  @ApiProperty({
    type: BookingTermsResponseDto,
    description:
      'Immutable hotel, room/guest, price, timezone and accepted-policy snapshot',
  })
  terms: BookingTermsResponseDto;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) holdExpiresAt: string;
  @ApiPropertyOptional() reference?: string;
  @ApiPropertyOptional({ format: 'date-time' }) acceptedAt?: string;
  @ApiPropertyOptional() paymentId?: string;
  @ApiPropertyOptional({ type: QuoteResponseDto })
  cancellation?: QuoteResponseDto;
  @ApiProperty({ type: [ActionSummaryDto] }) actions: ActionSummaryDto[];
}
export class BookingDetailDto extends BookingResponseDto {
  @ApiProperty({ type: [BookingRefundDto], description: 'Recorded Stripe refund statuses (PAY-03); empty until a refund record exists' })
  refunds: BookingRefundDto[];
}
export class SearchItemDto {
  @ApiProperty({ type: HotelResponseDto }) hotel: HotelResponseDto;
  @ApiProperty({ type: RatingResponseDto }) rating: RatingResponseDto;
  @ApiProperty() matchingNightlyPrice: number;
  @ApiProperty() currency: string;
  @ApiProperty({ type: [RoomResponseDto] }) rooms: RoomResponseDto[];
}
export class SearchPageDto {
  @ApiProperty({ type: [SearchItemDto] }) items: SearchItemDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
  @ApiProperty({ format: 'date' }) checkIn: string;
  @ApiProperty({ format: 'date' }) checkOut: string;
}
export class BookingGroupsDto {
  @ApiProperty({ type: [BookingResponseDto] }) upcoming: BookingResponseDto[];
  @ApiProperty({ type: [BookingResponseDto] }) past: BookingResponseDto[];
  @ApiProperty({ type: [BookingResponseDto] }) cancelled: BookingResponseDto[];
}
export class GroupedBookingsDto {
  @ApiProperty({ type: BookingGroupsDto }) groups: BookingGroupsDto;
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'integer' },
    example: { upcoming: 1, past: 0, cancelled: 0 },
  })
  groupCounts: object;
}
export class HotelReservationDto extends BookingResponseDto {
  @ApiProperty({ description: 'Name of the guest who booked (HTL-22)' })
  guestName: string;
}
export class HotelReservationsDto {
  @ApiProperty({ type: [HotelReservationDto] }) items: HotelReservationDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
}
export class AvailableRoomsPageDto {
  @ApiProperty({ type: [RoomResponseDto] }) items: RoomResponseDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
}
export class CalendarCellDto {
  @ApiProperty() roomId: string;
  @ApiProperty({ format: 'date' }) localDate: string;
  @ApiProperty({ enum: ['available', 'booked', 'held', 'blocked'] })
  state: string;
  @ApiPropertyOptional() bookingId?: string;
  @ApiPropertyOptional() reference?: string;
}
export class AvailabilityResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() roomId: string;
  @ApiPropertyOptional({ enum: ['bookable', 'blocked'] }) kind?: string;
  @ApiPropertyOptional({ format: 'date' }) start?: string;
  @ApiPropertyOptional({ format: 'date' }) end?: string;
  @ApiPropertyOptional() removed?: boolean;
}
