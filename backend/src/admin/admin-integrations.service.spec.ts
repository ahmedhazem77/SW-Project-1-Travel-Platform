import { ServiceUnavailableException } from '@nestjs/common';
import { AdminIntegrationsService } from './admin-integrations.service';

const providerPort = (rows: { createdAt: string }[] = []) => ({
  exists: jest.fn().mockResolvedValue(true),
  setActive: jest.fn().mockResolvedValue(undefined),
  listForAdmin: jest.fn().mockResolvedValue({ data: rows, total: rows.length }),
});

const createService = (airlines: unknown = null, hotels: unknown = null, notifications: unknown = null) =>
  new (AdminIntegrationsService as any)(airlines, hotels, notifications);

describe('AdminIntegrationsService', () => {
  it('checks provider existence on the matching provider', async () => {
    const airlines = providerPort();
    const hotels = providerPort();
    const service = new (AdminIntegrationsService as any)(airlines, hotels, null);

    await expect(service.providerExists('airline' as never, 'a1')).resolves.toBe(true);
    expect(airlines.exists).toHaveBeenCalledWith('a1');
    expect(hotels.exists).not.toHaveBeenCalled();
  });

  it('deactivates and reactivates a provider', async () => {
    const hotels = providerPort();
    const service = new (AdminIntegrationsService as any)(null, hotels, null);

    await service.setProviderStatus('hotel' as never, 'h1', 'inactive');
    await service.setProviderStatus('hotel' as never, 'h1', 'active');
    expect(hotels.setActive).toHaveBeenNthCalledWith(1, 'h1', false);
    expect(hotels.setActive).toHaveBeenNthCalledWith(2, 'h1', true);
  });

  it('merges flight and hotel bookings, newest first', async () => {
    const airlines = providerPort([{ createdAt: '2026-11-01' }]);
    const hotels = providerPort([{ createdAt: '2026-11-05' }]);
    const service = new (AdminIntegrationsService as any)(airlines, hotels, null);

    const result = (await service.listBookings({} as never)) as {
      data: { createdAt: string }[];
      total: number;
    };
    expect(result.total).toBe(2);
    expect(result.data[0].createdAt).toBe('2026-11-05');
  });

  it('only queries hotels when the type filter is hotel', async () => {
    const airlines = providerPort();
    const hotels = providerPort();
    const service = new (AdminIntegrationsService as any)(airlines, hotels, null);

    await service.listBookings({ type: 'hotel' } as never);
    expect(airlines.listForAdmin).not.toHaveBeenCalled();
    expect(hotels.listForAdmin).toHaveBeenCalled();
  });

  it('throws 503 when the provider is not bound', () => {
    const service = new (AdminIntegrationsService as any)(null, null, null);
    expect(() => service.providerExists('hotel' as never, 'h1')).toThrow(
      ServiceUnavailableException,
    );
  });

  it('refuses to report delivery when notifications are not bound', async () => {
    const service = new (AdminIntegrationsService as any)(null, null, null);
    await expect(service.notify('u1', 'suspension', 'T', 'M')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('hands the notification to the bound port', async () => {
    const notifications = { notify: jest.fn().mockResolvedValue(undefined) };
    const service = new (AdminIntegrationsService as any)(null, null, notifications);

    await service.notify('u1', 'suspension', 'T', 'M');
    expect(notifications.notify).toHaveBeenCalledWith('u1', 'suspension', 'T', 'M');
  });
});