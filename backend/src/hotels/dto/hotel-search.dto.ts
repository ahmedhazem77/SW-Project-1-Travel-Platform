import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
export class PageDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  page = 1;
  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
export class RoomDatesDto {
  @ApiProperty({ format: 'date' }) @IsString() checkIn: string;
  @ApiProperty({ format: 'date' }) @IsString() checkOut: string;
}
export class HotelDetailsDto {
  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsString()
  checkIn?: string;
  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsString()
  checkOut?: string;
}
export class HotelSearchDto extends PageDto {
  @ApiPropertyOptional({ description: 'City or country is required' })
  @IsOptional()
  @IsMongoId()
  cityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() countryId?: string;
  @ApiProperty({ format: 'date', example: '2026-12-01' })
  @IsString()
  checkIn: string;
  @ApiProperty({ format: 'date', example: '2026-12-03' })
  @IsString()
  checkOut: string;
  @ApiProperty({ minimum: 1, example: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  guests: number;
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  roomCount = 1;
  @ApiPropertyOptional({
    example: 'EGP',
    description: 'Required for price filters or price sorting',
  })
  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  currency?: string;
  @ApiPropertyOptional({
    minimum: 0,
    description: 'Inclusive integer minor units',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPrice?: number;
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxPrice?: number;
  @ApiPropertyOptional({ minimum: 1, maximum: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(5)
  minRating?: number;
  @ApiPropertyOptional({
    default: 'id',
    enum: ['id', 'priceAsc', 'priceDesc', 'ratingAsc', 'ratingDesc'],
  })
  @IsIn(['id', 'priceAsc', 'priceDesc', 'ratingAsc', 'ratingDesc'])
  sort: 'id' | 'priceAsc' | 'priceDesc' | 'ratingAsc' | 'ratingDesc' = 'id';
}
