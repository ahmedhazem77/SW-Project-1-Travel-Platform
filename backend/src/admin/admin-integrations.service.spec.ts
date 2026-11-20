import { ServiceUnavailableException } from '@nestjs/common';
import { AdminIntegrationsService } from './admin-integrations.service';

describe('AdminIntegrationsService', () => {
  const service = new AdminIntegrationsService();

  it('fails closed instead of dropping account notifications (ACC-15, ACC-16, GEN-01)', async () => {
    await expect(
      service.notify(
        'user-1',
        'account_suspended',
        'Account suspended',
        'Your account has been suspended by an administrator.',
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
