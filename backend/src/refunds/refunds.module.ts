import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Refund, RefundSchema } from './schemas/refund.schema';
import { RefundsService } from './refunds.service';
import { RefundsController } from './refunds.controller';
import { PaymentsCoreModule } from '../payments/payments-core.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Refund.name, schema: RefundSchema }]),
    PaymentsCoreModule, // Payment collection + Stripe
    NotificationsModule, // refund notifications
  ],
  controllers: [RefundsController],
  providers: [RefundsService],
  exports: [RefundsService],
})
export class RefundsModule {}
