import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  Equals,
  IsArray,
  IsInt,
  IsMongoId,
  IsString,
  IsUUID,
  IsOptional,
  IsIn,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PageDto } from '../../hotels/dto/hotel-search.dto';
import type { BookingStatus } from '../../hotels/hotel.types';
export class BookingRoomDto {
  @ApiProperty() @IsMongoId() roomId: string;
  @ApiProperty({ minimum: 0, example: 1 })
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  adults: number;
  @ApiProperty({
    type: [Number],
    example: [8],
    description: 'Children ages 0-17; at least one adult in the reservation',
  })
  @IsArray()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(17, { each: true })
  childrenAges: number[];
}
export class CreateBookingDto {
  @ApiProperty() @IsMongoId() hotelId: string;
  @ApiProperty({ format: 'date', example: '2026-12-01' })
  @IsString()
  checkIn: string;
  @ApiProperty({ format: 'date', example: '2026-12-03' })
  @IsString()
  checkOut: string;
  @ApiProperty({ type: [BookingRoomDto], minItems: 1 })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique((r: BookingRoomDto) => r.roomId)
  @ValidateNested({ each: true })
  @Type(() => BookingRoomDto)
  rooms: BookingRoomDto[];
}
export class CancelBookingDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID('4') quoteId: string;
  @ApiProperty({ enum: [true] }) @Equals(true) confirm: true;
}
export class HotelReservationListDto extends PageDto {
  @ApiPropertyOptional({
    enum: ['pending', 'confirmed', 'completed', 'expired', 'cancelled'],
  })
  @IsOptional()
  @IsIn(['pending', 'confirmed', 'completed', 'expired', 'cancelled'])
  status?: BookingStatus;
}
export type BookingGroup = 'upcoming' | 'past' | 'cancelled';
export class OwnerBookingListDto extends HotelReservationListDto {
  @ApiPropertyOptional({ enum: ['upcoming', 'past', 'cancelled'] })
  @IsOptional()
  @IsIn(['upcoming', 'past', 'cancelled'])
  group?: BookingGroup;
}
