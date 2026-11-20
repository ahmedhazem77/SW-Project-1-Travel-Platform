
import {
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';

import {
  IsMongoId,
  IsOptional,
  IsString,
} from 'class-validator';

export class AddDayDto {
  @ApiProperty({
    description: 'MongoDB ID of the city for this day',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  cityId!: string;

  @ApiPropertyOptional({
    description: 'Optional notes for this itinerary day',
    example: 'Visit the city center in the morning',
  })
  @IsOptional()
  @IsString()
  notes?: string;
}
