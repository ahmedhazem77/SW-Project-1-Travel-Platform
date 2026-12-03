import { ServiceUnavailableException } from '@nestjs/common';
import { jest } from '@jest/globals';
import type { CurrencyService } from '../reference/currency.service';
import { AccountIntegrationsService } from './account-integrations.service';

describe('AccountIntegrationsService (ACC-12)', () => {
  const currencies = {} as CurrencyService;
  const lookup = (value: boolean) => ({
    hasUpcomingConfirmedBookings: jest.fn(async () => value),
  });

  it('returns each provider answer', async () => {
    const service = new AccountIntegrationsService(currencies, lookup(true), lookup(false));
    expect(await service.hasUpcomingConfirmedFlightBookings('u')).toBe(true);
    expect(await service.hasUpcomingConfirmedHotelBookings('u')).toBe(false);
  });

  it('fails closed when a provider is not bound', async () => {
    const service = new AccountIntegrationsService(currencies, undefined, undefined);
    await expect(service.hasUpcomingConfirmedFlightBookings('u')).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.hasUpcomingConfirmedHotelBookings('u')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('propagates a provider failure instead of treating it as no bookings', async () => {
    const broken = { hasUpcomingConfirmedBookings: jest.fn(async () => { throw new Error('down'); }) };
    const service = new AccountIntegrationsService(currencies, broken, lookup(false));
    await expect(service.hasUpcomingConfirmedFlightBookings('u')).rejects.toThrow('down');
  });
});
