import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsMongoId } from 'class-validator';

import {
  LINKED_BOOKING_KINDS,
  type LinkedBookingKind,
} from '../schemas/linked-booking.schema';

export class LinkBookingDto {
  @ApiProperty({ enum: LINKED_BOOKING_KINDS })
  @IsIn(LINKED_BOOKING_KINDS)
  kind!: LinkedBookingKind;

  @ApiProperty({ description: 'ID of a confirmed booking owned by the caller' })
  @IsMongoId()
  bookingId!: string;

  @ApiProperty({ description: 'ID of the itinerary day to attach it to' })
  @IsMongoId()
  dayId!: string;
}
