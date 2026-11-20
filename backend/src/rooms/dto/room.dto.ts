import {
  IsBoolean,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  Max,
  ValidateIf,
  Equals,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
export class CreateRoomDto {
  @ApiProperty({ example: '101' }) @IsString() @IsNotEmpty() roomNumber: string;
  @ApiProperty({ example: 'double' }) @IsString() @IsNotEmpty() type: string;
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  beds: number;
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  occupancy: number;
  @ApiProperty({
    minimum: 1,
    description: 'Integer minor units in the platform currency (PAY-04)',
    example: 10000,
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  nightlyPrice: number;
}
export class UpdateRoomDto extends PartialType(CreateRoomDto) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
}
export class AvailabilityDto {
  @ApiPropertyOptional({
    description: 'Required on PATCH; must belong to this room',
  })
  @IsOptional()
  @IsMongoId()
  rangeId?: string;
  @ApiPropertyOptional({
    enum: [true],
    description: 'PATCH-only whole-range removal',
  })
  @IsOptional()
  @Equals(true)
  remove?: true;
  @ApiPropertyOptional({ enum: ['bookable', 'blocked'] })
  @ValidateIf((o) => o.remove !== true)
  @IsIn(['bookable', 'blocked'])
  kind?: 'bookable' | 'blocked';
  @ApiPropertyOptional({ format: 'date', example: '2026-12-01' })
  @ValidateIf((o) => o.remove !== true)
  @IsString()
  start?: string;
  @ApiPropertyOptional({
    format: 'date',
    example: '2027-01-01',
    description: 'Exclusive end date',
  })
  @ValidateIf((o) => o.remove !== true)
  @IsString()
  end?: string;
}
