import { ServiceUnavailableException } from '@nestjs/common';
import { CurrencyService } from '../reference/currency.service';
import { AccountIntegrationsService } from './account-integrations.service';

describe('AccountIntegrationsService', () => {
  const currencies = {
    supportedCurrencies: jest.fn(),
  };
  const service = new AccountIntegrationsService(
    currencies as unknown as CurrencyService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('fails closed for flight bookings until Member 2 is wired (ACC-12)', async () => {
    await expect(
      service.hasUpcomingConfirmedFlightBookings('user-1'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('fails closed for hotel bookings until Member 3 exposes the check (ACC-12)', async () => {
    await expect(
      service.hasUpcomingConfirmedHotelBookings('user-1'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('reads supported currencies from Member 6 reference data (GEN-12, PAY-04)', async () => {
    currencies.supportedCurrencies.mockResolvedValue(['AED', 'EGP', 'EUR']);

    await expect(service.getSupportedCurrencies()).resolves.toEqual([
      'AED',
      'EGP',
      'EUR',
    ]);
  });
});
