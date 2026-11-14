import { Type, plainToInstance } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsNumber,
  IsMongoId,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
  validateSync,
} from 'class-validator';
import { ApiProperty, PartialType } from '@nestjs/swagger';
import { BadRequestException } from '@nestjs/common';
export class TierDto {
  @ApiProperty({ minimum: 0, example: 7 }) @IsInt() @Min(0) daysBefore: number;
  @ApiProperty({ minimum: 0, maximum: 100, example: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  refundPercent: number;
}
export class HotelPoliciesDto {
  @ApiProperty({ example: '14:00' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  checkInTime: string;
  @ApiProperty({ example: '12:00' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  checkOutTime: string;
  @ApiProperty({ type: [TierDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TierDto)
  tiers: TierDto[];
}
export class CreateHotelDto extends HotelPoliciesDto {
  @ApiProperty({ example: 'Cairo Hotel' })
  @IsString()
  @IsNotEmpty()
  name: string;
  @ApiProperty({ example: 'Cairo, Egypt' })
  @IsString()
  @IsNotEmpty()
  address: string;
  @ApiProperty() @IsString() description: string;
  @ApiProperty({
    description: 'Internal ObjectId mapped to the official city dataset',
  })
  @IsMongoId()
  cityId: string;
  @ApiProperty({
    description: 'Internal ObjectId mapped to the official country dataset',
  })
  @IsMongoId()
  countryId: string;
  @ApiProperty({
    type: [String],
    maxItems: 5,
    description: 'IDs from the validated shared media service',
  })
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsString({ each: true })
  photoIds: string[];
  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  starClass: number;
  @ApiProperty({ type: [String], example: ['wifi'] })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  amenities: string[];
  @ApiProperty({ example: 'Africa/Cairo' }) @IsString() timeZone: string;
  @ApiProperty({ example: 'EGP' }) @Matches(/^[A-Z]{3}$/) currency: string;
}
export class UpdateHotelDto extends PartialType(CreateHotelDto) {}
export function validateInput<T extends object>(
  cls: new () => T,
  input: unknown,
): T {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new BadRequestException('Expected an object');
  if (Object.values(input).some((value) => value === null))
    throw new BadRequestException(
      'Null fields are not accepted; omit unchanged fields',
    );
  const result = plainToInstance(cls, input);
  const errors = validateSync(result, {
    whitelist: true,
    forbidNonWhitelisted: true,
    validationError: { target: false, value: false },
  });
  if (errors.length) throw new BadRequestException(errors);
  return result;
}
