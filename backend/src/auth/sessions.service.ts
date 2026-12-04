import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'crypto';
import { isValidObjectId, Model, Types } from 'mongoose';
import { Session, SessionDocument } from './schemas/session.schema';

const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // ACC-06
const MAX_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 60 * 1000;

@Injectable()
export class SessionsService {
  constructor(
    @InjectModel(Session.name) private sessionModel: Model<SessionDocument>,
  ) {}

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private isActive(session: SessionDocument): boolean {
    const now = Date.now();
    return (
      !session.revokedAt &&
      session.expiresAt.getTime() > now &&
      now - session.lastActivityAt.getTime() < IDLE_TIMEOUT_MS
    );
  }

  async create(userId: string) {
    const refreshToken = randomBytes(48).toString('hex');
    const now = new Date();
    const session = await this.sessionModel.create({
      userId: new Types.ObjectId(userId),
      tokenHash: this.hash(refreshToken),
      lastActivityAt: now,
      expiresAt: new Date(now.getTime() + MAX_LIFETIME_MS),
    });
    return { session, refreshToken };
  }

  async findActiveById(sessionId: string): Promise<SessionDocument | null> {
    if (!isValidObjectId(sessionId)) return null;
    const session = await this.sessionModel.findById(sessionId).exec();
    return session && this.isActive(session) ? session : null;
  }

  async touch(session: SessionDocument): Promise<void> {
    if (Date.now() - session.lastActivityAt.getTime() < TOUCH_INTERVAL_MS)
      return;
    await this.sessionModel
      .updateOne({ _id: session._id }, { lastActivityAt: new Date() })
      .exec();
  }

  async rotate(refreshToken: string) {
    const now = new Date();
    const newToken = randomBytes(48).toString('hex');

    const session = await this.sessionModel
      .findOneAndUpdate(
        {
          tokenHash: this.hash(refreshToken),
          revokedAt: null,
          expiresAt: { $gt: now },
          lastActivityAt: {
            $gt: new Date(now.getTime() - IDLE_TIMEOUT_MS),
          },
        },
        {
          $set: {
            tokenHash: this.hash(newToken),
            lastActivityAt: now,
          },
        },
        { new: true },
      )
      .exec();

    if (!session) return null;

    return { session, refreshToken: newToken };
  }

  async revokeByRefreshToken(refreshToken: string): Promise<void> {
    await this.sessionModel
      .updateOne(
        { tokenHash: this.hash(refreshToken), revokedAt: null },
        { revokedAt: new Date() },
      )
      .exec();
  }

  async revoke(sessionId: string): Promise<void> {
    await this.sessionModel
      .updateOne({ _id: sessionId, revokedAt: null }, { revokedAt: new Date() })
      .exec();
  }

  async revokeAllForUser(
    userId: string,
    exceptSessionId?: string,
  ): Promise<void> {
    const filter: Record<string, unknown> = {
      userId: new Types.ObjectId(userId),
      revokedAt: null,
    };
    if (exceptSessionId) {
      filter._id = { $ne: new Types.ObjectId(exceptSessionId) };
    }
    await this.sessionModel
      .updateMany(filter, { revokedAt: new Date() })
      .exec();
  }
}
