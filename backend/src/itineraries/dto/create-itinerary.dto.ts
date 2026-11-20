
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

import {
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';

import { ItineraryVisibility } from '../schemas/itinerary.schema';

export class CreateItineraryDto {
  @ApiProperty({
    example: 'Italy Trip',
    minLength: 1,
    maxLength: 100,
    description: 'Name of the itinerary',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(100)
  title!: string;

  @ApiProperty({
    example: '2026-12-10',
    description: 'Start date of the itinerary',
  })
  @IsDateString()
  startDate!: string;

  @ApiProperty({
    type: [String],
    minItems: 1,
    description: 'MongoDB IDs of countries included in the trip',
    example: ['507f1f77bcf86cd799439011'],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsMongoId({ each: true })
  countryIds!: string[];

  @ApiPropertyOptional({
    enum: ItineraryVisibility,
    default: ItineraryVisibility.PRIVATE,
  })
  @IsOptional()
  @IsEnum(ItineraryVisibility)
  visibility?: ItineraryVisibility;
}
