
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsMongoId,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

import {
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';

import { ItineraryVisibility } from '../schemas/itinerary.schema';

export class CreateItineraryDto {
  @ApiProperty({
    example: 'Italy Trip',
    description: 'Name of the itinerary',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  title!: string;

  @ApiProperty({
    example: '2026-12-10',
    description: 'Start date of the itinerary',
  })
  @IsDateString()
  startDate!: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'MongoDB IDs of countries included in the trip',
    example: [],
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({ each: true })
  countryIds?: string[];

  @ApiPropertyOptional({
    enum: ItineraryVisibility,
    default: ItineraryVisibility.PRIVATE,
  })
  @IsOptional()
  @IsEnum(ItineraryVisibility)
  visibility?: ItineraryVisibility;
}
