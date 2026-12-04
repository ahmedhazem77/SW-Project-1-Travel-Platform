import { jest } from '@jest/globals';
import { Role } from '../enums/role.enum';
import { AdminService } from './admin.service';

describe('AdminService.createModerator rollback', () => {
  const fn = () => jest.fn<(...args: any[]) => Promise<any>>();
  const users = { create: fn(), remove: fn() };
  const assignments = { create: fn(), removeForUser: fn() };
  const audit = { log: fn() };
  const integrations = { providerExists: fn() };
  const mail = { send: fn() };
  const service = new AdminService(users as never, assignments as never, audit as never, integrations as never, mail as never);
  const dto = {
    name: 'M', email: 'm@x.com', temporaryPassword: 'Temp123!', role: Role.HOTEL_MODERATOR,
    providerId: '507f1f77bcf86cd799439011',
  };
  beforeEach(() => {
    jest.clearAllMocks();
    mail.send.mockResolvedValue(undefined);
    integrations.providerExists.mockResolvedValue(true);
    users.create.mockResolvedValue({ id: 'u1', email: 'm@x.com' });
  });

  it('removes the user when the assignment fails', async () => {
    assignments.create.mockRejectedValue(new Error('boom'));
    await expect(service.createModerator(dto as never, 'a')).rejects.toThrow('boom');
    expect(assignments.removeForUser).toHaveBeenCalledWith('u1');
    expect(users.remove).toHaveBeenCalledWith('u1');
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('keeps the user on success', async () => {
    assignments.create.mockResolvedValue({});
    await service.createModerator(dto as never, 'a');
    expect(users.remove).not.toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalled();
    expect(mail.send).toHaveBeenCalledWith('m@x.com', expect.any(String), expect.any(String));
  });

  it('does not fail or roll back when the invitation email fails', async () => {
    assignments.create.mockResolvedValue({});
    mail.send.mockRejectedValue(new Error('smtp down'));
    await expect(service.createModerator(dto as never, 'a')).resolves.toBeDefined();
    expect(users.remove).not.toHaveBeenCalled();
  });
});
