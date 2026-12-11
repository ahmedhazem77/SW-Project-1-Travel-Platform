import { ApiProperty } from '@nestjs/swagger';
import { IsMongoId, ValidateIf } from 'class-validator';

export class SetPostItineraryDto {
  @ApiProperty({
    type: String,
    nullable: true,
    example: '6735f0c2a1b2c3d4e5f60800',
    description: 'Id of one of your public itineraries, or null to detach',
  })
  @ValidateIf((_, value) => value !== null)
  @IsMongoId()
  itineraryId: string | null;
}
