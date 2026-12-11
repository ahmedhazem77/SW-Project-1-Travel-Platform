import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import { NotificationsService } from './notifications.service';
import { NotificationType } from './schemas/notification.schema';

describe('NotificationsService email copy (GEN-01-B)', () => {
  const userId = new Types.ObjectId().toString();
  const input = { userId, type: NotificationType.BOOKING_CONFIRMED, title: 'Booking confirmed', message: 'Done' };
  const make = (send: () => Promise<boolean>) => {
    const model = { create: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 'n1' }) };
    const mail = { send: jest.fn(send) };
    const users = { findContacts: jest.fn(async () => new Map([[userId, { name: 'Ana', email: 'ana@example.com' }]])) };
    const service = new NotificationsService(model as never, mail as never, users as never);
    return { service, mail, model };
  };
  const flush = () => new Promise((resolve) => setImmediate(resolve));

  it('emails the user next to the in-app notification', async () => {
    const { service, mail } = make(async () => true);
    await service.create(input);
    await flush();
    expect(mail.send).toHaveBeenCalledWith('ana@example.com', 'Booking confirmed', expect.stringContaining('Done'));
  });

  it('still creates the notification when the email fails', async () => {
    const { service, mail } = make(async () => { throw new Error('smtp down'); });
    await expect(service.create(input)).resolves.toEqual({ id: 'n1' });
    await flush();
    expect(mail.send).toHaveBeenCalled();
  });
});
