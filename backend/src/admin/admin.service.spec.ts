import { jest } from '@jest/globals';
import { Role } from '../enums/role.enum';
import { AdminService } from './admin.service';

describe('AdminService.createModerator rollback', () => {
  const fn = () => jest.fn<(...args: any[]) => Promise<any>>();
  const users = { create: fn(), remove: fn() };
  const assignments = { create: fn(), removeForUser: fn() };
  const audit = { log: fn() };
  const integrations = { providerExists: fn() };
  const service = new AdminService(users as never, assignments as never, audit as never, integrations as never, { send: jest.fn() } as never);
  const dto = {
    name: 'M', email: 'm@x.com', temporaryPassword: 'Temp123!', role: Role.HOTEL_MODERATOR,
    providerId: '507f1f77bcf86cd799439011',
  };
  beforeEach(() => {
    jest.clearAllMocks();
    integrations.providerExists.mockResolvedValue(true);
    users.create.mockResolvedValue({ id: 'u1' });
  });

  it('removes the user when the assignment fails', async () => {
    assignments.create.mockRejectedValue(new Error('boom'));
    await expect(service.createModerator(dto as never, 'a')).rejects.toThrow('boom');
    expect(assignments.removeForUser).toHaveBeenCalledWith('u1');
    expect(users.remove).toHaveBeenCalledWith('u1');
  });

  it('keeps the user on success', async () => {
    assignments.create.mockResolvedValue({});
    await service.createModerator(dto as never, 'a');
    expect(users.remove).not.toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalled();
  });
});
