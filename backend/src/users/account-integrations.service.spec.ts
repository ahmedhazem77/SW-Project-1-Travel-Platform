import { ServiceUnavailableException } from '@nestjs/common';
import { AccountIntegrationsService } from './account-integrations.service';

const port = (value: boolean) => ({
  hasUpcomingConfirmedBookings: jest.fn().mockResolvedValue(value),
});

describe('AccountIntegrationsService', () => {
  it('reports a future confirmed flight booking', async () => {
    const flights = port(true);
    const service = new AccountIntegrationsService(flights, port(false));
    await expect(service.hasUpcomingConfirmedFlightBookings('u1')).resolves.toBe(true);
    expect(flights.hasUpcomingConfirmedBookings).toHaveBeenCalledWith('u1');
  });

  it('reports a future confirmed hotel booking', async () => {
    const hotels = port(true);
    const service = new AccountIntegrationsService(port(false), hotels);
    await expect(service.hasUpcomingConfirmedHotelBookings('u1')).resolves.toBe(true);
    expect(hotels.hasUpcomingConfirmedBookings).toHaveBeenCalledWith('u1');
  });

  it('returns false when there are no upcoming bookings', async () => {
    const service = new AccountIntegrationsService(port(false), port(false));
    await expect(service.hasUpcomingConfirmedFlightBookings('u1')).resolves.toBe(false);
    await expect(service.hasUpcomingConfirmedHotelBookings('u1')).resolves.toBe(false);
  });

  it('throws when the flight provider is unavailable', () => {
    const service = new AccountIntegrationsService(null, port(false));
    expect(() => service.hasUpcomingConfirmedFlightBookings('u1')).toThrow(
      ServiceUnavailableException,
    );
  });

  it('throws when the hotel provider is unavailable', () => {
    const service = new AccountIntegrationsService(port(false), null);
    expect(() => service.hasUpcomingConfirmedHotelBookings('u1')).toThrow(
      ServiceUnavailableException,
    );
  });
});