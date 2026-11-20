import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { CurrencyService } from '../reference/currency.service';

/**
 * Calls into other members' modules. Booking checks fail closed until the
 * owners expose them (Member 2 flights, Member 3 hotels).
 */
@Injectable()
export class AccountIntegrationsService {
  constructor(private readonly currencies: CurrencyService) {}

  // TODO(Member 2): FlightBookingsService.hasUpcomingConfirmedBookings(userId)
  async hasUpcomingConfirmedFlightBookings(_userId: string): Promise<boolean> {
    throw new ServiceUnavailableException(
      'TODO(Member 2): flight upcoming-booking check is not available yet',
    );
  }

  // TODO(Member 3): HotelBookingsService.hasUpcomingConfirmedBookings(userId)
  async hasUpcomingConfirmedHotelBookings(_userId: string): Promise<boolean> {
    throw new ServiceUnavailableException(
      'TODO(Member 3): hotel upcoming-booking check is not available yet',
    );
  }

  async getSupportedCurrencies(): Promise<string[]> {
    return this.currencies.supportedCurrencies();
  }
}
