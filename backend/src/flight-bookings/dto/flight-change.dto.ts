import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsMongoId, IsOptional, Matches, Max, Min } from 'class-validator';
import { CabinClass } from '../../flights/schemas/flight.schema';
import { FlightChangeStatus } from '../schemas/flight-change.schema';

export class ChangeFlightDto {
  @ApiProperty({ description: 'The flight to move to. Same route and cabin as the leg being changed.' })
  @IsMongoId()
  newFlightId: string;

  @ApiPropertyOptional({ example: 0, default: 0, description: '0 = outbound flight, 1 = return flight' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1)
  legIndex: number = 0;
}

export class ChangeOptionsQueryDto {
  @ApiPropertyOptional({ default: 0, description: '0 = outbound flight, 1 = return flight' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1)
  legIndex: number = 0;

  @ApiProperty({ example: '2026-12-20', description: 'Local date at the origin airport' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date: string;
}

export class ChangeQuoteDto {
  @ApiProperty() flightId: string;
  @ApiProperty() flightNumber: string;
  @ApiProperty() airlineName: string;
  @ApiProperty() departureUtc: Date;
  @ApiProperty() arrivalUtc: Date;
  @ApiProperty({ enum: CabinClass }) cabinClass: CabinClass;
  @ApiPropertyOptional({ description: 'Free seats on the new flight when it was quoted' }) availableSeats?: number;
  @ApiProperty({ description: 'Fare plus extra baggage of the leg on the new flight' }) newLegPriceMinor: number;
  @ApiProperty({ description: 'Fare plus extra baggage of the leg now' }) currentLegPriceMinor: number;
  @ApiProperty({ description: 'Positive: pay this more. Negative: this is refunded. Zero: nothing to settle.' }) differenceMinor: number;
  @ApiProperty() currency: string;
}

export class PaymentRequiredDto {
  @ApiProperty({ example: 'flight' }) bookingType: 'flight';
  @ApiProperty({ description: 'The change id, not the booking id' }) bookingId: string;
  @ApiProperty() amountMinor: number;
  @ApiProperty() currency: string;
}

export class FlightChangeResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: FlightChangeStatus }) status: FlightChangeStatus;
  @ApiProperty() bookingId: string;
  @ApiProperty() legIndex: number;
  @ApiProperty({ type: ChangeQuoteDto }) quote: ChangeQuoteDto;
  @ApiProperty({ description: 'A difference to pay must be paid before this time or the change lapses' }) paymentDeadline: Date;
  @ApiProperty({ description: 'The baggage and cancellation policies of the new flight were accepted' }) policiesAccepted: boolean;
  @ApiPropertyOptional({ type: PaymentRequiredDto, description: 'Present while the change waits for payment. Accept the policies and pay with the Payments API.' })
  paymentRequired?: PaymentRequiredDto;
}

export class ChangeOptionsResponseDto {
  @ApiProperty({ type: [ChangeQuoteDto] }) items: ChangeQuoteDto[];
}
