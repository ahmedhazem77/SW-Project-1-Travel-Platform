import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import { CurrencyService } from '../reference/currency.service';

@Injectable()
export class AccountIntegrationsService {
  constructor(private readonly moduleRef: ModuleRef) {}

  async hasUpcomingConfirmedFlightBookings(
    userId: string,
  ): Promise<boolean> {
    const flights = this.moduleRef.get(
      FlightBookingsService,
      { strict: false },
    );

    return flights.hasUpcomingConfirmedBookings(userId);
  }

  async hasUpcomingConfirmedHotelBookings(
    userId: string,
  ): Promise<boolean> {
    const hotels = this.moduleRef.get(
      HotelBookingsService,
      { strict: false },
    );

    return hotels.hasUpcomingConfirmedBookings(userId);
  }

  async getSupportedCurrencies(): Promise<string[]> {
    const currencies = this.moduleRef.get(
      CurrencyService,
      { strict: false },
    );

    return currencies.supportedCurrencies();
  }
}
