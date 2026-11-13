import { Type, plainToInstance } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsInt, IsMongoId, IsNotEmpty, IsString, Matches, Max, Min, ValidateNested, validateSync } from 'class-validator';
import { PartialType } from '@nestjs/swagger';
import { BadRequestException } from '@nestjs/common';
export class TierDto {
  @IsInt() @Min(0) daysBefore: number;
  @IsInt() @Min(0) @Max(100) refundPercent: number;
}
export class HotelPoliciesDto {
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) checkInTime: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) checkOutTime: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => TierDto) tiers: TierDto[];
}
export class CreateHotelDto extends HotelPoliciesDto {
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsNotEmpty() address: string;
  @IsString() description: string;
  @IsMongoId() cityId: string;
  @IsMongoId() countryId: string;
  @IsArray() @ArrayMaxSize(5) @ArrayUnique() @IsString({ each: true }) photoIds: string[];
  @IsInt() @Min(1) @Max(5) starClass: number;
  @IsArray() @ArrayUnique() @IsString({ each: true }) amenities: string[];
  @IsString() timeZone: string;
  @Matches(/^[A-Z]{3}$/) currency: string;
}
export class UpdateHotelDto extends PartialType(CreateHotelDto) {}
export function validateInput<T extends object>(cls: new () => T, input: unknown): T {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Expected an object');
  const result = plainToInstance(cls, input);
  const errors = validateSync(result, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length) throw new BadRequestException(errors);
  return result;
}
