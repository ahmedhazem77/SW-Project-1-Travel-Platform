import { Injectable, Logger } from '@nestjs/common';

/**
 * Calls into other members' modules. Replace the bodies once those services exist.
 */
@Injectable()
export class AccountIntegrationsService {
  private readonly logger = new Logger(AccountIntegrationsService.name);

  // TODO(Member 2): FlightBookingsService.hasUpcomingConfirmedBookings(userId)
  async hasUpcomingConfirmedFlightBookings(_userId: string): Promise<boolean> {
    this.logger.warn(
      'TODO(Member 2): hasUpcomingConfirmedFlightBookings — returning false',
    );
    return false;
  }

  // TODO(Member 3): HotelBookingsService.hasUpcomingConfirmedBookings(userId)
  async hasUpcomingConfirmedHotelBookings(_userId: string): Promise<boolean> {
    this.logger.warn(
      'TODO(Member 3): hasUpcomingConfirmedHotelBookings — returning false',
    );
    return false;
  }

  // TODO(Member 6): CountriesService.getSupportedCurrencies()
  async getSupportedCurrencies(): Promise<string[]> {
    this.logger.warn(
      'TODO(Member 6): getSupportedCurrencies — using sample fallback list',
    );
    return ['EGP', 'AED', 'GBP', 'USD', 'EUR', 'JPY', 'SAR'];
  }
}
