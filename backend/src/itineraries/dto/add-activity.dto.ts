
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class AddActivityDto {
  @ApiProperty({ maxLength: 150, example: 'Visit the Colosseum' })
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  title!: string;

  @ApiPropertyOptional({ example: 'Guided morning visit' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439011' })
  @IsOptional()
  @IsMongoId()
  attractionId?: string;

  @ApiPropertyOptional({
    pattern: '^([01]\\d|2[0-3]):[0-5]\\d$',
    example: '09:30',
  })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'time must be in HH:mm 24-hour format',
  })
  time?: string;

  @ApiPropertyOptional({
    minimum: 0,
    description: 'Integer minor units',
    example: 2500,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  costMinor?: number;

  @ApiPropertyOptional({
    pattern: '^[A-Z]{3}$',
    example: 'EUR',
    description: 'Required when costMinor is supplied',
  })
  @ValidateIf((dto: AddActivityDto) => dto.costMinor !== undefined)
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  costCurrency?: string;
}
