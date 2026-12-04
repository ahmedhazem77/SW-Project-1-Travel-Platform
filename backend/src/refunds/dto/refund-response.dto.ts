import { ApiProperty } from '@nestjs/swagger';
import { RefundReason, RefundStatus } from '../schemas/refund.schema';

// Response shape (Swagger only)
export class RefundViewDto {
  @ApiProperty() _id: string;
  @ApiProperty() paymentId: string;
  @ApiProperty({ enum: ['flight', 'hotel'] }) bookingType: string;
  @ApiProperty() bookingId: string;
  @ApiProperty() userId: string;
  @ApiProperty({ description: 'Exact integer in minor units (cents)' })
  amountMinor: number;
  @ApiProperty({ example: 'USD' }) currency: string;
  @ApiProperty({ enum: RefundReason }) reason: RefundReason;
  @ApiProperty({ nullable: true, type: String, required: false })
  sourceActionId?: string;
  @ApiProperty({ nullable: true, type: String }) stripeRefundId: string | null;
  @ApiProperty({ enum: RefundStatus }) status: RefundStatus;
  @ApiProperty({ nullable: true, type: String }) failureMessage: string | null;
}
