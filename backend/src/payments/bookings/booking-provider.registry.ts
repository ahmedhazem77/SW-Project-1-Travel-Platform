import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  BookingType,
  PayableBookingProvider,
} from './payable-booking.interface';

/**
 * A simple "phone book": Flight and Hotel booking services register
 * themselves here, and Payments looks them up by type.
 * This avoids circular imports between modules.
 *
 * Members 2 & 3 call (e.g. in onModuleInit):
 *   this.registry.register('flight', this);
 */
@Injectable()
export class BookingProviderRegistry {
  private readonly providers = new Map<BookingType, PayableBookingProvider>();

  register(type: BookingType, provider: PayableBookingProvider): void {
    this.providers.set(type, provider);
  }

  get(type: BookingType): PayableBookingProvider {
    const provider = this.providers.get(type);
    if (!provider) {
      throw new ServiceUnavailableException(
        `${type} bookings are not connected to payments yet`,
      );
    }
    return provider;
  }
}
