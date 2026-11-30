
import {
  ArrayUnique,
  IsArray,
  IsMongoId,
} from 'class-validator';

import { ApiProperty } from '@nestjs/swagger';

export class ReorderDaysDto {
  @ApiProperty({
    description: 'All itinerary day IDs in their new order',
    type: [String],
    example: [
      '507f1f77bcf86cd799439011',
      '507f191e810c19729de860ea',
    ],
  })
  @IsArray()
  @ArrayUnique()
  @IsMongoId({ each: true })
  dayIds!: string[];
}
