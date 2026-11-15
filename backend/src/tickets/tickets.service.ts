import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import type { AuthUser } from '../common/auth-placeholders';
import { ETicketView, toETicketView } from './e-ticket.view';
import { ETicketSource, toFlightActor } from './member2.ports';

@Injectable()
export class TicketsService {
  constructor(private readonly source: ETicketSource) {}

  /**
   * FLT-23: e-ticket of a CONFIRMED booking. Access rules and status checks are
   * Member 2's (their getETicket throws 404 / 409); this only formats the data.
   */
  async getETicket(bookingId: Types.ObjectId, user: AuthUser): Promise<ETicketView> {
    const data = await this.source.getETicket(bookingId.toString(), toFlightActor(user));
    return toETicketView(data);
  }
}
