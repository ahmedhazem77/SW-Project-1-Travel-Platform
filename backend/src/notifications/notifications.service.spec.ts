import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import { NotificationsService } from './notifications.service';
import { NotificationType } from './schemas/notification.schema';

describe('NotificationsService email', () => {
  const userId = new Types.ObjectId().toHexString();
  const model = {
    create: jest.fn<(d: unknown) => Promise<unknown>>(async (d) => d),
    insertMany: jest.fn<(d: unknown[]) => Promise<unknown[]>>(async (d) => d),
  };
  const users = { findById: jest.fn<(id: string) => Promise<unknown>>() };
  const mail = { send: jest.fn<(...a: string[]) => Promise<void>>(async () => undefined) };
  const service = new NotificationsService(model as never, users as never, mail as never);
  const input = {
    userId,
    type: Object.values(NotificationType)[0],
    title: 'Title',
    message: 'Message',
  };

  const flush = () => new Promise((r) => setImmediate(r));
  beforeEach(() => {
    jest.clearAllMocks();
    mail.send.mockResolvedValue(undefined);
  });

  it('emails the user after creating a notification', async () => {
    users.findById.mockResolvedValue({ email: 'u@x.com' });
    await service.create(input);
    await flush();
    expect(mail.send).toHaveBeenCalledWith('u@x.com', 'Title', 'Message');
  });

  it('emails every user of createForMany', async () => {
    const other = new Types.ObjectId().toHexString();
    users.findById.mockResolvedValue({ email: 'u@x.com' });
    await service.createForMany([userId, other], { type: input.type, title: 'T', message: 'M' });
    await flush();
    expect(mail.send).toHaveBeenCalledTimes(2);
  });

  it('sends no mail and does not fail for a user without an email', async () => {
    users.findById.mockResolvedValue({});
    await expect(service.create(input)).resolves.toBeDefined();
    await flush();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('does not wait for the mail to be sent', async () => {
    users.findById.mockResolvedValue({ email: 'u@x.com' });
    mail.send.mockReturnValue(new Promise<void>(() => undefined));
    await expect(service.create(input)).resolves.toBeDefined();
  });

  it('still creates the notification when the user lookup fails', async () => {
    users.findById.mockRejectedValue(new Error('gone'));
    await expect(service.create(input)).resolves.toBeDefined();
    await flush();
    expect(mail.send).not.toHaveBeenCalled();
  });
});
