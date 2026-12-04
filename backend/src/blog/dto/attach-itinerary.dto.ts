import { ApiProperty } from '@nestjs/swagger';
import { IsMongoId, ValidateIf } from 'class-validator';

export class AttachItineraryDto {
  @ApiProperty({
    nullable: true,
    type: String,
    example: '6735f0c2a1b2c3d4e5f60800',
    description: "Id of one of the author's own itineraries, or null to detach",
  })
  @ValidateIf((_o, v) => v !== null)
  @IsMongoId()
  itineraryId: string | null;
}
