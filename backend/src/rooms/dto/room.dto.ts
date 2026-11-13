import { IsBoolean, IsIn, IsInt, IsMongoId, IsNotEmpty, IsOptional, IsString, Min, ValidateIf, Equals } from 'class-validator';
import { PartialType } from '@nestjs/swagger';
export class CreateRoomDto {
  @IsString() @IsNotEmpty() roomNumber: string;
  @IsString() @IsNotEmpty() type: string;
  @IsInt() @Min(1) beds: number;
  @IsInt() @Min(1) occupancy: number;
  @IsInt() @Min(1) nightlyPrice: number;
}
export class UpdateRoomDto extends PartialType(CreateRoomDto) { @IsOptional() @IsBoolean() active?: boolean; }
export class AvailabilityDto {
  @IsOptional() @IsMongoId() rangeId?: string;
  @IsOptional() @Equals(true) remove?: true;
  @ValidateIf(o => o.remove !== true) @IsIn(['bookable', 'blocked']) kind?: 'bookable' | 'blocked';
  @ValidateIf(o => o.remove !== true) @IsString() start?: string;
  @ValidateIf(o => o.remove !== true) @IsString() end?: string;
}
