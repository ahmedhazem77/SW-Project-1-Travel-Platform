import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import { NotificationsService } from './notifications.service';
import { NotificationType } from './schemas/notification.schema';

describe('NotificationsService email', () => {
  const userId = new Types.ObjectId().toHexString();
  const model = { create: jest.fn<(d: unknown) => Promise<unknown>>(async (d) => d) };
  const users = { findById: jest.fn<(id: string) => Promise<unknown>>() };
  const mail = { send: jest.fn<(...a: string[]) => Promise<void>>(async () => undefined) };
  const service = new NotificationsService(model as never, users as never, mail as never);
  const input = {
    userId,
    type: Object.values(NotificationType)[0],
    title: 'Title',
    message: 'Message',
  };

  beforeEach(() => jest.clearAllMocks());

  it('emails the user after creating a notification', async () => {
    users.findById.mockResolvedValue({ email: 'u@x.com' });
    await service.create(input);
    expect(mail.send).toHaveBeenCalledWith('u@x.com', 'Title', 'Message');
  });

  it('still creates the notification when the user lookup fails', async () => {
    users.findById.mockRejectedValue(new Error('gone'));
    await expect(service.create(input)).resolves.toBeDefined();
    expect(mail.send).not.toHaveBeenCalled();
  });
});
