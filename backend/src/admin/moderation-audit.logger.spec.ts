import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import { AuditAction } from '../enums/audit-action.enum';
import { AdminAuditLogger } from './moderation-audit.logger';

describe('AdminAuditLogger', () => {
  const audit = { log: jest.fn<(...args: any[]) => Promise<any>>() };
  const logger = new AdminAuditLogger(audit as never);
  const actorId = new Types.ObjectId();
  const targetId = new Types.ObjectId();

  it('maps moderation actions into the admin audit log inside the given session', async () => {
    const session = {} as never;
    await logger.log({ actorId, action: 'content.hide', targetType: 'post', targetId, details: { a: 1 } }, session);
    expect(audit.log).toHaveBeenCalledWith(
      {
        actorId: actorId.toString(),
        action: AuditAction.CONTENT_HIDDEN,
        targetType: 'post',
        targetId: targetId.toString(),
        details: { a: 1, moderationAction: 'content.hide' },
      },
      session,
    );
  });

  it('fails on an unmapped action rather than dropping the entry', async () => {
    await expect(logger.log({ actorId, action: 'x', targetType: 'post', targetId })).rejects.toThrow();
  });
});
