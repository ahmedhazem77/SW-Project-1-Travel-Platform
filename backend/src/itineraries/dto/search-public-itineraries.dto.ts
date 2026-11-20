
import {
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class SearchPublicItinerariesDto {
  @ApiPropertyOptional({
    description:
      'Case-insensitive keyword currently matched against itinerary titles.',
    example: 'Italy',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by country ID',
  })
  @IsOptional()
  @IsMongoId()
  countryId?: string;

  @ApiPropertyOptional({
    description: 'Filter by city ID',
  })
  @IsOptional()
  @IsMongoId()
  cityId?: string;

  @ApiPropertyOptional({
    description: 'Minimum itinerary duration in days',
    minimum: 1,
    maximum: 60,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  minDays?: number;

  @ApiPropertyOptional({
    description: 'Maximum itinerary duration in days',
    minimum: 1,
    maximum: 60,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  maxDays?: number;

  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    default: 10,
    minimum: 1,
    maximum: 10,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  limit: number = 10;
}
