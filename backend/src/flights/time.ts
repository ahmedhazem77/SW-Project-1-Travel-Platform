// Small time zone helpers on top of Intl. Times are stored in UTC and shown
// in the airport's own IANA zone.

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

export function tzOffsetMinutes(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / MINUTE_MS);
}

// Every instant at which the clock in `timeZone` shows this wall time.
// Normally one. None when the clock skips the time (spring forward), two when
// it shows the time twice (clocks go back). Sorted earliest first.
function instantsFor(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date[] {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  // The offsets a day before and a day after cover both sides of a clock change.
  const offsets = new Set([
    tzOffsetMinutes(new Date(wall - DAY_MS), timeZone),
    tzOffsetMinutes(new Date(wall + DAY_MS), timeZone),
  ]);
  const found = new Set<number>();
  for (const offset of offsets) {
    const utc = wall - offset * MINUTE_MS;
    if (tzOffsetMinutes(new Date(utc), timeZone) === offset) found.add(utc);
  }
  return [...found].sort((a, b) => a - b).map((ms) => new Date(ms));
}

export type LocalTimeResult =
  | { ok: true; utc: Date }
  | { ok: false; reason: 'invalid' | 'nonexistent' | 'ambiguous' | 'offset_mismatch' };

// A local time typed by a moderator, read in the airport's zone:
//   "2026-12-20T10:30"        normal times
//   "2026-10-25T01:30+01:00"  with the UTC offset, needed only when the clock
//                             shows that time twice
// A time the clock skips, or a repeated time without an offset, is rejected
// instead of being guessed.
export function resolveLocalDateTime(value: string, timeZone: string): LocalTimeResult {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?:([+-])(\d{2}):(\d{2}))?$/.exec(value);
  if (!m) return { ok: false, reason: 'invalid' };
  const [year, month, day, hour, minute] = m.slice(1, 6).map(Number);
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59
  ) {
    return { ok: false, reason: 'invalid' };
  }
  const instants = instantsFor(year, month, day, hour, minute, timeZone);
  if (instants.length === 0) return { ok: false, reason: 'nonexistent' };

  if (m[6]) {
    const offset = (m[6] === '-' ? -1 : 1) * (Number(m[7]) * 60 + Number(m[8]));
    const match = instants.find((i) => tzOffsetMinutes(i, timeZone) === offset);
    return match ? { ok: true, utc: match } : { ok: false, reason: 'offset_mismatch' };
  }
  if (instants.length > 1) return { ok: false, reason: 'ambiguous' };
  return { ok: true, utc: instants[0] };
}

// First instant of a calendar day in the zone. Some zones change their clock
// at midnight: if midnight is skipped the day starts when the clock jumps, if
// it happens twice the day starts at the first one.
function startOfLocalDay(year: number, month: number, day: number, timeZone: string): Date {
  const instants = instantsFor(year, month, day, 0, 0, timeZone);
  if (instants.length) return instants[0];
  const wall = Date.UTC(year, month - 1, day);
  const before = tzOffsetMinutes(new Date(wall - DAY_MS), timeZone);
  return new Date(wall - before * MINUTE_MS);
}

// UTC range [start, end) of one calendar day in the given zone.
export function localDayRangeUtc(isoDate: string, timeZone: string) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return {
    start: startOfLocalDay(y, m, d, timeZone),
    end: startOfLocalDay(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), timeZone),
  };
}

export function isRealDate(isoDate: string): boolean {
  const [y, m, d] = isoDate.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

// "2026-12-20T12:00:00+04:00"
export function formatLocalIso(date: Date, timeZone: string): string {
  const offset = tzOffsetMinutes(date, timeZone);
  const local = new Date(date.getTime() + offset * MINUTE_MS);
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${local.toISOString().slice(0, 19)}${sign}${hh}:${mm}`;
}
