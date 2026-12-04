import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import { BOOKING_TYPES } from '../gateways/booking-gateway';
import type { BookingType } from '../gateways/booking-gateway';

const CARD_HELP =
  'Stripe test tokens: pm_card_visa (success), pm_card_chargeDeclined (declined), ' +
  'pm_card_chargeDeclinedInsufficientFunds (no money). ' +
  'The frontend will get this token from Stripe Elements, so card numbers never reach our server.';

// POST /api/payments
export class CreatePaymentDto {
  @ApiProperty({ enum: BOOKING_TYPES, example: 'flight' })
  @IsIn(BOOKING_TYPES)
  bookingType: BookingType;

  @ApiProperty({
    example: '6740a1b2c3d4e5f6a7b8c9d0',
    description: 'The booking _id',
  })
  @IsMongoId()
  bookingId: string;

  @ApiProperty({ example: 'pm_card_visa', description: CARD_HELP })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  paymentMethodId: string;
}

// POST /api/payments/:id/retry
export class RetryPaymentDto {
  @ApiProperty({ example: 'pm_card_visa', description: CARD_HELP })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  paymentMethodId: string;
}

// /api/bookings/:type/:id/...
export class BookingParamsDto {
  @ApiProperty({ enum: BOOKING_TYPES })
  @IsIn(BOOKING_TYPES)
  type: BookingType;

  @ApiProperty({ description: 'The booking _id' })
  @IsMongoId()
  id: string;
}

// Response shapes (Swagger only)
export class PaymentViewDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: BOOKING_TYPES }) bookingType: BookingType;
  @ApiProperty() bookingId: string;
  @ApiProperty({ description: 'Exact integer in minor units (cents)' })
  amountMinor: number;
  @ApiProperty({ description: 'amountMinor / 100, for display only' })
  amount: number;
  @ApiProperty({ example: 'USD' }) currency: string;
  @ApiProperty({ enum: ['PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED'] })
  status: string;
  @ApiProperty({ nullable: true, type: String }) failureMessage: string | null;
  @ApiProperty() attempts: number;
  @ApiProperty({ description: 'True once the booking module confirmed it' })
  bookingSettled: boolean;
  @ApiProperty({ description: 'Minor units already refunded' })
  refundedMinor: number;
  @ApiProperty({ nullable: true, type: String })
  stripePaymentIntentId: string | null;
  @ApiProperty({ required: false }) message?: string;
}

export class WebhookReceivedDto {
  @ApiProperty({ example: true }) received: boolean;
}
