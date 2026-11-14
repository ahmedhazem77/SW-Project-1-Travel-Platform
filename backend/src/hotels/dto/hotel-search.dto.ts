import { Type } from 'class-transformer';
import { IsIn, IsInt, IsMongoId, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
export class PageDto {
  @Type(() => Number) @IsInt() @Min(1) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}
export class RoomDatesDto { @IsString() checkIn: string; @IsString() checkOut: string; }
export class HotelDetailsDto {
  @IsOptional() @IsString() checkIn?: string;
  @IsOptional() @IsString() checkOut?: string;
}
export class HotelSearchDto extends PageDto {
  @IsOptional() @IsMongoId() cityId?: string;
  @IsOptional() @IsMongoId() countryId?: string;
  @IsString() checkIn: string;
  @IsString() checkOut: string;
  @Type(() => Number) @IsInt() @Min(1) guests: number;
  @Type(() => Number) @IsInt() @Min(1) roomCount = 1;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) minPrice?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) maxPrice?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(5) minRating?: number;
  @IsIn(['id', 'priceAsc', 'priceDesc', 'ratingAsc', 'ratingDesc']) sort: 'id' | 'priceAsc' | 'priceDesc' | 'ratingAsc' | 'ratingDesc' = 'id';
}
