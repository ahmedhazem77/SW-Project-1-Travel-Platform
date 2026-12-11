import { ApiProperty } from '@nestjs/swagger';
import { FlightBookingResponseDto } from './flight-booking.dto';
import { FlightChangeResponseDto } from './flight-change.dto';

export class ChangeResultDto {
  @ApiProperty({ type: FlightChangeResponseDto }) change: FlightChangeResponseDto;
  @ApiProperty({ description: 'true when the change is done (nothing to pay, or a refund was requested)' }) applied: boolean;
  @ApiProperty({ type: FlightBookingResponseDto }) booking: FlightBookingResponseDto;
}

