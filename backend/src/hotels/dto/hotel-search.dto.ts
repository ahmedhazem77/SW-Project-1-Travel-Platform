import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
} from '../../common/dto/pagination-query.dto';
export class PageDto {
  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  page = 1;
  @ApiPropertyOptional({
    type: 'integer',
    default: DEFAULT_PAGE_LIMIT,
    minimum: 1,
    maximum: MAX_PAGE_LIMIT,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_LIMIT)
  limit = DEFAULT_PAGE_LIMIT;
}
export class RoomDatesDto {
  @ApiProperty({ format: 'date' }) @IsString() checkIn: string;
  @ApiProperty({ format: 'date' }) @IsString() checkOut: string;
}
export class AvailableRoomsDto extends PageDto {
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
  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  roomCount = 1;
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
