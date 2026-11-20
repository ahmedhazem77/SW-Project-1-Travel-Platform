import type { ClientSession, Connection } from 'mongoose';

/**
 * Runs `work` in a MongoDB transaction: either every write inside it is saved,
 * or none is. Used where two collections must stay consistent, e.g. inserting
 * a Like and incrementing the post's likeCount.
 *
 * withTransaction() retries automatically on transient errors (e.g. two
 * requests writing the same post at once). Pass `session` to every query inside.
 */
export async function runInTransaction<T>(
  connection: Connection,
  work: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const session = await connection.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

/** True for MongoDB's duplicate-key error (a unique index rejected the write). */
export function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}
