import { ApiProperty } from '@nestjs/swagger';
import { RefundReason, RefundStatus } from '../schemas/refund.schema';

/** Customer-facing refund state, not the booking outbox delivery state. */
export class BookingRefundDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: RefundStatus }) status: RefundStatus;
  @ApiProperty({ enum: RefundReason }) reason: RefundReason;
  @ApiProperty({ description: 'Refund amount in integer minor units' }) amountMinor: number;
  @ApiProperty() currency: string;
}
