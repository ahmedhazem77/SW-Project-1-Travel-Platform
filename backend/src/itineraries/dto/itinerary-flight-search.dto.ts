import { PartialType, ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';
import { FlightSearchQueryDto } from '../../flights/dto/flight-search.dto';

export class ItineraryFlightSearchDto extends PartialType(
  FlightSearchQueryDto,
) {
  @ApiProperty({ example: 'CAI', description: 'Chosen origin airport ID or IATA code' })
  @IsString()
  @IsNotEmpty()
  declare origin: string;

  @IsOptional()
  @IsString()
  destination?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  departureDate?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  returnDate?: string;
}
