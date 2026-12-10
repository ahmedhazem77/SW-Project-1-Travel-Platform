import { BadRequestException } from '@nestjs/common';

export type AdminBookingKind = 'flight' | 'hotel';
export interface AdminBookingFilter {
  status?: string;
  createdAt?: { $gte?: Date; $lte?: Date };
  travelStart?: { $gte?: Date; $lte?: Date };
}
export interface AdminBookingSummary {
  id: string;
  type: AdminBookingKind;
  userId: string;
  userName?: string | null;
  userEmail?: string | null;
  bookingReference: string | null;
  status: string;
  amountMinor: number;
  currency: string;
  createdAt: Date;
  providers?: { id: string; name: string | null }[];
  travelStart?: string | null;
  travelEnd?: string | null;
}
export interface AdminBookingSource {
  type: AdminBookingKind;
  count(filter: AdminBookingFilter): Promise<number>;
  read(filter: AdminBookingFilter, offset: number, limit: number): Promise<AdminBookingSummary[]>;
}

const PAGE_SIZE = 10;
const statuses = new Set(['pending', 'pending_payment', 'confirmed', 'cancelled', 'expired', 'completed']);

function dateBound(value: string, end: boolean): Date {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dateOnly ? `${value}T00:00:00.000Z` : value);
  if (!Number.isFinite(date.getTime()) || (dateOnly && date.toISOString().slice(0, 10) !== value)) {
    throw new BadRequestException('Invalid booking date range');
  }
  if (dateOnly && end) date.setUTCHours(23, 59, 59, 999);
  return date;
}

function compare(a: AdminBookingSummary, b: AdminBookingSummary): number {
  return b.createdAt.getTime() - a.createdAt.getTime()
    || (a.id === b.id ? 0 : a.id > b.id ? -1 : 1)
    || a.type.localeCompare(b.type);
}

// Each provider reads only its own collection. Merge bounded batches rather
// than returning a separate page from each provider or loading every booking.
export async function readAdminBookings(
  query: { page?: number; type?: AdminBookingKind; status?: string; from?: string; to?: string; dateBasis?: 'created' | 'travel_start' },
  sources: readonly AdminBookingSource[],
) {
  const page = query.page ?? 1;
  const offset = (page - 1) * PAGE_SIZE;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset + PAGE_SIZE)) {
    throw new BadRequestException('Invalid booking page');
  }
  if (query.type !== undefined && query.type !== 'flight' && query.type !== 'hotel') {
    throw new BadRequestException('Invalid booking type');
  }
  if (query.status !== undefined && !statuses.has(query.status)) {
    throw new BadRequestException('Invalid booking status');
  }
  const basis = query.dateBasis ?? 'created';
  if (basis !== 'created' && basis !== 'travel_start') throw new BadRequestException('Invalid date basis');
  if (basis === 'travel_start' && [query.from, query.to].some((v) => v !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(v))) {
    throw new BadRequestException('Travel date bounds must be YYYY-MM-DD');
  }
  const createdAt: NonNullable<AdminBookingFilter['createdAt']> = {};
  if (query.from !== undefined) createdAt.$gte = dateBound(query.from, false);
  if (query.to !== undefined) createdAt.$lte = dateBound(query.to, true);
  if (createdAt.$gte && createdAt.$lte && createdAt.$gte > createdAt.$lte) {
    throw new BadRequestException('from must not be after to');
  }
  const selected = sources.filter((source) =>
    !query.type || source.type === query.type,
  );
  const streams = await Promise.all(selected.map(async (source) => {
    const filter: AdminBookingFilter = {};
    if (query.from !== undefined || query.to !== undefined) {
      if (basis === 'travel_start') filter.travelStart = createdAt;
      else filter.createdAt = createdAt;
    }
    if (query.status !== undefined) {
      filter.status = query.status === 'pending' || query.status === 'pending_payment'
        ? source.type === 'flight' ? 'pending_payment' : 'pending'
        : query.status;
    }
    return { source, filter, total: await source.count(filter), offset: 0, rows: [] as AdminBookingSummary[], index: 0 };
  }));
  const total = streams.reduce((sum, stream) => sum + stream.total, 0);
  const result = (items: AdminBookingSummary[]) => ({ items, total, page, limit: PAGE_SIZE, totalPages: Math.ceil(total / PAGE_SIZE) });
  if (offset >= total) return result([]);
  const active = streams.filter((stream) => stream.total > 0);
  if (active.length === 1) {
    const stream = active[0];
    return result(await stream.source.read(stream.filter, offset, PAGE_SIZE));
  }

  const items: AdminBookingSummary[] = [];
  for (let position = 0; position < offset + PAGE_SIZE; position++) {
    await Promise.all(active.map(async (stream) => {
      if (stream.index < stream.rows.length || stream.offset >= stream.total) return;
      stream.rows = await stream.source.read(stream.filter, stream.offset, 50);
      stream.index = 0;
      stream.offset += stream.rows.length;
      // Concurrent deletion can shorten a source after the count.
      if (stream.rows.length === 0) stream.offset = stream.total;
    }));
    let next: (typeof active)[number] | undefined;
    for (const stream of active) {
      const candidate = stream.rows[stream.index];
      if (candidate && (!next || compare(candidate, next.rows[next.index]) < 0)) next = stream;
    }
    if (!next) break;
    const row = next.rows[next.index++];
    if (position >= offset) items.push(row);
  }
  return result(items);
}
