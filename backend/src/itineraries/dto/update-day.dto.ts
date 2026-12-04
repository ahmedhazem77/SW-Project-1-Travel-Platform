
import {
  IsMongoId,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateDayDto {
  @ApiPropertyOptional({
    description: 'New city ID for this itinerary day',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsMongoId()
  cityId?: string;

  @ApiPropertyOptional({
    description: 'Updated notes for this itinerary day',
    maxLength: 2000,
    example: 'Visit the Colosseum in the morning',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
