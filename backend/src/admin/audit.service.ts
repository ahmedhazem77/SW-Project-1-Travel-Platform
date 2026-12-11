import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model } from 'mongoose';
import { Types } from 'mongoose';
import { AuditLog, AuditLogDocument } from './schemas/audit-log.schema';
import { AuditAction } from '../enums/audit-action.enum';
import { QueryAuditLogsDto } from './dto/query-audit-logs.dto';

const PAGE_SIZE = 10;

export interface AuditEntry {
  actorId: string;
  action: AuditAction;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectModel(AuditLog.name) private model: Model<AuditLogDocument>,
  ) {}

  /** Pass `session` to write the entry in the caller's transaction. */
  async log(entry: AuditEntry, session?: ClientSession) {
    const [doc] = await this.model.create(
      [{ ...entry, actorId: new Types.ObjectId(entry.actorId) }],
      { session },
    );
    return doc;
  }

  async findAll(query: QueryAuditLogsDto) {
    const page = query.page ?? 1;
    const filter: Record<string, unknown> = {};
    if (query.action) filter.action = query.action;
    if (query.actorId) filter.actorId = new Types.ObjectId(query.actorId);

    const [data, total] = await Promise.all([
      this.model
        .find(filter)
        .sort({ timestamp: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);

    return {
      data,
      total,
      page,
      limit: PAGE_SIZE,
      totalPages: Math.ceil(total / PAGE_SIZE),
    };
  }
}
