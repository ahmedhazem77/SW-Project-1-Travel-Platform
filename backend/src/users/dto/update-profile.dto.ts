import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Length, Matches } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Ahmed Hassan' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100, { message: 'Name must be between 2 and 100 characters' })
  name?: string;

  @ApiPropertyOptional({ example: '+201001234567' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^\+?[0-9\s\-()]{7,20}$/, {
    message: 'Phone number must be 7 to 20 digits and may start with +',
  })
  phone?: string;

  @ApiPropertyOptional({
    example: 'EGP',
    description: 'ISO 4217 code of a supported currency',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z]{3}$/, {
    message: 'Preferred currency must be a 3-letter currency code',
  })
  preferredCurrency?: string;
}
