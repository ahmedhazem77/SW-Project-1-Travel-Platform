import {
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CurrencyService } from '../reference/currency.service';

/** What the account module needs from a booking module (ACC-12). */
export interface UpcomingBookingsLookup {
  hasUpcomingConfirmedBookings(userId: string): Promise<boolean>;
}

/**
 * Tokens bound by AccountBookingsModule. Users defines them and never imports the
 * booking modules, so booking-side auth wiring cannot create a module cycle.
 */
export const FLIGHT_BOOKINGS_LOOKUP = Symbol('ACCOUNT_FLIGHT_BOOKINGS_LOOKUP');
export const HOTEL_BOOKINGS_LOOKUP = Symbol('ACCOUNT_HOTEL_BOOKINGS_LOOKUP');

/** Calls into other members' modules. */
@Injectable()
export class AccountIntegrationsService {
  constructor(
    private readonly currencies: CurrencyService,
    @Optional()
    @Inject(FLIGHT_BOOKINGS_LOOKUP)
    private readonly flights?: UpcomingBookingsLookup,
    @Optional()
    @Inject(HOTEL_BOOKINGS_LOOKUP)
    private readonly hotels?: UpcomingBookingsLookup,
  ) {}

  hasUpcomingConfirmedFlightBookings(userId: string): Promise<boolean> {
    return this.check(this.flights, userId, 'flight');
  }

  hasUpcomingConfirmedHotelBookings(userId: string): Promise<boolean> {
    return this.check(this.hotels, userId, 'hotel');
  }

  getSupportedCurrencies(): Promise<string[]> {
    return this.currencies.supportedCurrencies();
  }

  // An unbound provider is unknown, not "no bookings": fail closed.
  private async check(
    lookup: UpcomingBookingsLookup | undefined,
    userId: string,
    kind: string,
  ): Promise<boolean> {
    if (!lookup) {
      throw new ServiceUnavailableException(
        `Cannot verify ${kind} bookings right now`,
      );
    }
    return lookup.hasUpcomingConfirmedBookings(userId);
  }
}
