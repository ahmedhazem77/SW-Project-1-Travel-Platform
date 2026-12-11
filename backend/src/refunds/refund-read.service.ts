import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { BookingType } from '../payments/gateways/booking-gateway';
import type { BookingRefundDto } from './dto/booking-refund.dto';
import { Refund, RefundDocument } from './schemas/refund.schema';

@Injectable()
export class RefundReadService {
  constructor(@InjectModel(Refund.name) private readonly refunds: Model<RefundDocument>) {}

  /** Call only after booking authorization; also scope to the booking owner. */
  async listForBooking(type: BookingType, bookingId: string | string[], ownerId: string): Promise<BookingRefundDto[]> {
    const rows = await this.refunds.find({
      bookingType: type,
      bookingId: { $in: [bookingId].flat().map((id) => new Types.ObjectId(id)) },
      userId: new Types.ObjectId(ownerId),
    }).sort({ createdAt: -1, _id: -1 }).lean();
    return rows.map((row) => ({
      id: String(row._id),
      status: row.status,
      reason: row.reason,
      amountMinor: row.amountMinor,
      currency: row.currency,
    }));
  }
}
