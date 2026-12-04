
import {
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';

import {
  IsMongoId,
  IsOptional,
  IsString,
  MaxLength,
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
    maxLength: 2000,
    example: 'Visit the city center in the morning',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
