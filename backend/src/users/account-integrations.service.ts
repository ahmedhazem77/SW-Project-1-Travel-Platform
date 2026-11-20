import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  FLIGHT_BOOKING_CHECK,
  HOTEL_BOOKING_CHECK,
} from '../integrations/integration.ports';
import type { UpcomingBookingsPort } from '../integrations/integration.ports';

type CurrencyProvider = {
  getSupportedCurrencies(): Promise<string[]>;
};

@Injectable()
export class AccountIntegrationsService {
  constructor(
    @Inject(FLIGHT_BOOKING_CHECK) private readonly flights: UpcomingBookingsPort | null,
    @Inject(HOTEL_BOOKING_CHECK) private readonly hotels: UpcomingBookingsPort | null,
    @Inject('REFERENCE_CURRENCIES') private readonly currencies?: CurrencyProvider | null,
  ) {}

  hasUpcomingConfirmedFlightBookings(userId: string): Promise<boolean> {
    return this.check(this.flights, 'flight', userId);
  }

  hasUpcomingConfirmedHotelBookings(userId: string): Promise<boolean> {
    return this.check(this.hotels, 'hotel', userId);
  }

  // Currencies listed in Countries.csv (Member 6's reference data)
  getSupportedCurrencies(): Promise<string[]> {
    if (!this.currencies) {
      throw new ServiceUnavailableException('Currency list unavailable');
    }
    return this.currencies.getSupportedCurrencies();
  }

  // An unavailable provider is an error, never "no bookings"
  private check(port: UpcomingBookingsPort | null, name: string, userId: string) {
    if (!port) {
      throw new ServiceUnavailableException(`Booking check unavailable: ${name}`);
    }
    return port.hasUpcomingConfirmedBookings(userId);
  }
}