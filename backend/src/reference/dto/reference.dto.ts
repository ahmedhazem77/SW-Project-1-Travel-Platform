import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

// ---------------------------------------------------------------- queries

export class ReferenceSearchQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Search in name or official code (case-insensitive)', example: 'ca' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class CitiesQueryDto extends ReferenceSearchQueryDto {
  @ApiPropertyOptional({ description: 'Only cities of this country (official code)', example: 'EG' })
  @IsOptional()
  @Transform(upper)
  @Matches(/^[A-Z]{2}$/, { message: 'country must be a 2-letter country code' })
  country?: string;
}

export class AttractionsQueryDto extends ReferenceSearchQueryDto {
  @ApiPropertyOptional({ description: 'Only attractions in this city (official city_id)', example: 'cairo' })
  @IsOptional()
  @Transform(lower)
  @Matches(/^[a-z0-9]+([_-][a-z0-9]+)*$/, { message: 'city must be an official city_id, e.g. new_york' })
  city?: string;
}

// ---------------------------------------------------------------- responses

/** A parent record embedded in a child (a city's country, an attraction's city). */
export class ReferenceParentDto {
  @ApiProperty({ description: 'ObjectId, for references such as Member 5\'s cityId', example: '673a1f77bcf86cd799430001' })
  id: string;

  @ApiProperty({ description: 'Official code from the CSV', example: 'EG' })
  code: string;

  @ApiProperty({ example: 'Egypt' })
  name: string;
}

export class CountryDto {
  @ApiProperty({ example: '673a1f77bcf86cd799430001' })
  id: string;

  @ApiProperty({ description: 'Official code (ISO 3166-1 alpha-2)', example: 'EG' })
  code: string;

  @ApiProperty({ example: 'Egypt' })
  name: string;

  @ApiProperty({ description: 'ISO 4217 currency code', example: 'EGP' })
  currency: string;
}

export class CityDto {
  @ApiProperty({ example: '673a1f77bcf86cd799430011' })
  id: string;

  @ApiProperty({ description: 'Official city_id', example: 'cairo' })
  code: string;

  @ApiProperty({ example: 'Cairo' })
  name: string;

  @ApiProperty({ type: ReferenceParentDto })
  country: ReferenceParentDto;
}

export class AttractionDto {
  @ApiProperty({ example: '673a1f77bcf86cd799430021' })
  id: string;

  @ApiProperty({ description: 'Official attraction_id', example: 'att-1' })
  code: string;

  @ApiProperty({ example: 'Giza Pyramids and Sphinx' })
  name: string;

  @ApiProperty({ type: ReferenceParentDto, example: { id: '673a1f77bcf86cd799430011', code: 'cairo', name: 'Cairo' } })
  city: ReferenceParentDto;
}

export class CurrencyDto {
  @ApiProperty({ description: 'ISO 4217 currency code', example: 'EUR' })
  code: string;

  @ApiProperty({ type: [String], description: 'Countries that use it (official codes)', example: ['DE', 'FR'] })
  countries: string[];
}
