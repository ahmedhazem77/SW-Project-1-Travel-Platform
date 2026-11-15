import {
  formatLocalIso,
  isRealDate,
  localDayRangeUtc,
  parseLocalDateTime,
  tzOffsetMinutes,
} from './time';

describe('time zones', () => {
  it('knows offsets, including daylight saving', () => {
    expect(tzOffsetMinutes(new Date('2026-01-15T12:00:00Z'), 'Europe/London')).toBe(0);
    expect(tzOffsetMinutes(new Date('2026-07-15T12:00:00Z'), 'Europe/London')).toBe(60);
    expect(tzOffsetMinutes(new Date('2026-07-15T12:00:00Z'), 'America/New_York')).toBe(-240);
    expect(tzOffsetMinutes(new Date('2026-07-15T12:00:00Z'), 'Asia/Kolkata')).toBe(330);
  });

  it('reads a local time in the airport zone', () => {
    expect(parseLocalDateTime('2026-12-20T10:30', 'Asia/Dubai')?.toISOString()).toBe('2026-12-20T06:30:00.000Z');
    expect(parseLocalDateTime('2026-12-20T10:30', 'America/New_York')?.toISOString()).toBe('2026-12-20T15:30:00.000Z');
  });

  it('rejects impossible dates and times', () => {
    expect(parseLocalDateTime('2026-02-30T10:00', 'UTC')).toBeNull();
    expect(parseLocalDateTime('2026-12-20T25:00', 'UTC')).toBeNull();
    expect(parseLocalDateTime('20 Dec 2026', 'UTC')).toBeNull();
    expect(isRealDate('2026-02-29')).toBe(false);
    expect(isRealDate('2028-02-29')).toBe(true);
  });

  it('turns a local calendar day into a UTC range', () => {
    const { start, end } = localDayRangeUtc('2026-12-20', 'Asia/Dubai');
    expect(start.toISOString()).toBe('2026-12-19T20:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-20T20:00:00.000Z');
  });

  it('handles the short day when clocks go forward', () => {
    const { start, end } = localDayRangeUtc('2026-03-29', 'Europe/London');
    expect(end.getTime() - start.getTime()).toBe(23 * 3_600_000);
  });

  it('formats local times with their offset', () => {
    expect(formatLocalIso(new Date('2026-12-20T08:00:00Z'), 'Asia/Dubai')).toBe('2026-12-20T12:00:00+04:00');
    expect(formatLocalIso(new Date('2026-12-20T08:00:00Z'), 'America/New_York')).toBe('2026-12-20T03:00:00-05:00');
  });
});
