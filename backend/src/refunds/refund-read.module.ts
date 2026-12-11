import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Refund, RefundSchema } from './schemas/refund.schema';
import { RefundReadService } from './refund-read.service';

// No Stripe or booking dependencies: safe for isolated booking modules.
@Module({
  imports: [MongooseModule.forFeature([{ name: Refund.name, schema: RefundSchema }])],
  providers: [RefundReadService],
  exports: [RefundReadService],
})
export class RefundReadModule {}
