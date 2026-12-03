import { BadRequestException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import { ProviderType } from '../enums/provider-type.enum';
import { AirlineStatus } from '../airlines/schemas/airline.schema';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { BookingType } from './enums/booking-type.enum';
import { AdminIntegrationsService } from './admin-integrations.service';

describe('AdminIntegrationsService', () => {
  const id = new Types.ObjectId().toString();
  const airlines = { findById: jest.fn<(...args: any[]) => Promise<any>>(), setStatus: jest.fn<(...args: any[]) => Promise<any>>() };
  const hotels = { exists: jest.fn<(...args: any[]) => Promise<any>>(), setProviderState: jest.fn<(...args: any[]) => Promise<any>>() };
  const flightBookings = { listForAdmin: jest.fn<(...args: any[]) => Promise<any>>() };
  const hotelBookings = { listForAdmin: jest.fn<(...args: any[]) => Promise<any>>() };
  const notifications = { create: jest.fn<(...args: any[]) => Promise<any>>() };
  const service = new AdminIntegrationsService(
    airlines as never,
    hotels as never,
    flightBookings as never,
    hotelBookings as never,
    notifications as never,
  );
  beforeEach(() => jest.clearAllMocks());

  it('checks provider existence through the owning services', async () => {
    hotels.exists.mockResolvedValue(true);
    airlines.findById.mockRejectedValue(new Error('nope'));
    expect(await service.providerExists(ProviderType.HOTEL, id)).toBe(true);
    expect(await service.providerExists(ProviderType.AIRLINE, id)).toBe(false);
    expect(await service.providerExists(ProviderType.HOTEL, 'bad')).toBe(false);
  });

  it('sets provider status through the owning services', async () => {
    await service.setProviderStatus(ProviderType.AIRLINE, id, 'inactive');
    expect(airlines.setStatus).toHaveBeenCalledWith(id, AirlineStatus.INACTIVE);
    await service.setProviderStatus(ProviderType.HOTEL, id, 'active');
    expect(hotels.setProviderState.mock.calls[0][2]).toBe(true);
    expect(hotels.setProviderState.mock.calls[0][0]).toMatchObject({ role: 'admin' });
  });

  it('lists bookings by type, or both without a type', async () => {
    flightBookings.listForAdmin.mockResolvedValue('F');
    hotelBookings.listForAdmin.mockResolvedValue('H');
    expect(await service.listBookings({ type: BookingType.FLIGHT })).toBe('F');
    expect(await service.listBookings({ type: BookingType.HOTEL })).toBe('H');
    expect(await service.listBookings({})).toEqual({ flights: 'F', hotels: 'H' });
  });

  it('creates a notification, and rejects an unknown type instead of skipping it', async () => {
    await service.notify(id, 'provider_deactivated', 'T', 'M');
    expect(notifications.create).toHaveBeenCalledWith({
      userId: id,
      type: NotificationType.PROVIDER_DEACTIVATED,
      title: 'T',
      message: 'M',
    });
    await expect(service.notify(id, 'weird', 'T', 'M')).rejects.toBeInstanceOf(BadRequestException);
  });
});
