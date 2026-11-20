
import {
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AddTransportCostDto {
  @ApiProperty({ description: 'Itinerary day to associate this expense with' })
  @IsMongoId()
  dayId!: string;

  @ApiProperty()
  @IsMongoId()
  fromCityId!: string;

  @ApiProperty()
  @IsMongoId()
  toCityId!: string;

  @ApiProperty({ maxLength: 50, example: 'train' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  mode!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ minimum: 0, description: 'Integer minor units' })
  @IsInt()
  @Min(0)
  amountMinor!: number;

  @ApiProperty({ pattern: '^[A-Z]{3}$', example: 'EUR' })
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency!: string;
}
