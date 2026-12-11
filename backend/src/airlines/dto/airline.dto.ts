import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AirlineStatus } from '../schemas/airline.schema';

export class CreateAirlineDto {
  @ApiProperty({ example: 'EgyptAir' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: 'MS', description: '2 or 3 letters/digits, unique' })
  @Matches(/^[A-Za-z0-9]{2,3}$/, { message: 'code must be 2-3 letters or digits' })
  code: string;

  @ApiPropertyOptional({ example: 'https://example.com/logo.png' })
  @IsOptional()
  @IsUrl({ require_tld: false })
  logoUrl?: string;
}

export class UpdateAirlineDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[A-Za-z0-9]{2,3}$/, { message: 'code must be 2-3 letters or digits' })
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ require_tld: false })
  logoUrl?: string;
}

export class BaggagePolicyDto {
  @ApiProperty({ example: 5000, description: 'Price of one extra bag, minor units, above 0' })
  @IsInt()
  @Min(1)
  extraBagPriceMinor: number;

  @ApiProperty({ example: 2, description: 'Most extra bags one passenger can add on a flight' })
  @IsInt()
  @Min(0)
  @Max(20)
  maxExtraBags: number;
}

export class CancellationTierDto {
  @ApiProperty({ example: 7, description: 'Whole days before departure' })
  @IsInt()
  @Min(0)
  daysBeforeDeparture: number;

  @ApiProperty({ example: 80, minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  refundPercent: number;
}

export class CancellationPolicyDto {
  @ApiProperty({
    type: [CancellationTierDto],
    example: [
      { daysBeforeDeparture: 14, refundPercent: 90 },
      { daysBeforeDeparture: 3, refundPercent: 50 },
    ],
  })
  @ValidateNested({ each: true })
  @Type(() => CancellationTierDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  tiers: CancellationTierDto[];
}

export class BaggagePolicyResponseDto extends BaggagePolicyDto {
  @ApiProperty() version: number;
}

export class CancellationPolicyResponseDto extends CancellationPolicyDto {
  @ApiProperty() version: number;
}

export class AirlineResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() code: string;
  @ApiPropertyOptional() logoUrl?: string;
  @ApiProperty({ enum: AirlineStatus }) status: AirlineStatus;
  @ApiProperty({ type: BaggagePolicyResponseDto }) baggagePolicy: BaggagePolicyResponseDto;
  @ApiProperty({ type: CancellationPolicyResponseDto }) cancellationPolicy: CancellationPolicyResponseDto;
}
