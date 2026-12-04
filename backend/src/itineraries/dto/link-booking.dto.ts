import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsMongoId } from 'class-validator';

export class LinkBookingDto {
  @ApiProperty({ enum: ['flight', 'hotel'] })
  @IsIn(['flight', 'hotel'])
  type!: 'flight' | 'hotel';

  @ApiProperty({ description: 'A confirmed booking owned by the caller' })
  @IsMongoId()
  bookingId!: string;

  @ApiProperty({ description: 'Itinerary day that receives the entry' })
  @IsMongoId()
  dayId!: string;
}
