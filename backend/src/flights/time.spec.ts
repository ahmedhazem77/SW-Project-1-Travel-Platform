import {
  formatLocalIso,
  isRealDate,
  localDayRangeUtc,
  resolveLocalDateTime,
  tzOffsetMinutes,
} from './time';

const utc = (value: string, zone: string) => {
  const r = resolveLocalDateTime(value, zone);
  return r.ok ? r.utc.toISOString() : r.reason;
};

describe('time zones', () => {
  it('knows offsets, including daylight saving', () => {
    expect(tzOffsetMinutes(new Date('2026-01-15T12:00:00Z'), 'Europe/London')).toBe(0);
    expect(tzOffsetMinutes(new Date('2026-07-15T12:00:00Z'), 'Europe/London')).toBe(60);
    expect(tzOffsetMinutes(new Date('2026-07-15T12:00:00Z'), 'America/New_York')).toBe(-240);
    expect(tzOffsetMinutes(new Date('2026-07-15T12:00:00Z'), 'Asia/Kolkata')).toBe(330);
  });

  it('formats local times with their offset', () => {
    expect(formatLocalIso(new Date('2026-12-20T08:00:00Z'), 'Asia/Dubai')).toBe('2026-12-20T12:00:00+04:00');
    expect(formatLocalIso(new Date('2026-12-20T08:00:00Z'), 'America/New_York')).toBe('2026-12-20T03:00:00-05:00');
  });

  it('checks real calendar dates', () => {
    expect(isRealDate('2026-02-29')).toBe(false);
    expect(isRealDate('2028-02-29')).toBe(true);
  });
});

describe('reading a local time (resolveLocalDateTime)', () => {
  it('reads normal times in the airport zone', () => {
    expect(utc('2026-12-20T10:30', 'Asia/Dubai')).toBe('2026-12-20T06:30:00.000Z');
    expect(utc('2026-12-20T10:30', 'America/New_York')).toBe('2026-12-20T15:30:00.000Z');
    expect(utc('2026-07-01T10:30', 'Europe/London')).toBe('2026-07-01T09:30:00.000Z');
  });

  it('rejects impossible dates and times', () => {
    expect(utc('2026-02-30T10:00', 'UTC')).toBe('invalid');
    expect(utc('2026-12-20T25:00', 'UTC')).toBe('invalid');
    expect(utc('2026-12-20T10:75', 'UTC')).toBe('invalid');
    expect(utc('20 Dec 2026', 'UTC')).toBe('invalid');
    expect(utc('2026-12-20T10:30Z', 'UTC')).toBe('invalid');
  });

  describe('clocks go forward (London, 29 March 2026: 01:00 jumps to 02:00)', () => {
    it('refuses a time the clock never shows', () => {
      expect(utc('2026-03-29T01:00', 'Europe/London')).toBe('nonexistent');
      expect(utc('2026-03-29T01:30', 'Europe/London')).toBe('nonexistent');
      expect(utc('2026-03-29T01:59', 'Europe/London')).toBe('nonexistent');
    });

    it('accepts the minutes either side of the gap', () => {
      expect(utc('2026-03-29T00:59', 'Europe/London')).toBe('2026-03-29T00:59:00.000Z');
      expect(utc('2026-03-29T02:00', 'Europe/London')).toBe('2026-03-29T01:00:00.000Z');
    });

    it('also refuses an offset for a skipped time', () => {
      expect(utc('2026-03-29T01:30+00:00', 'Europe/London')).toBe('nonexistent');
    });

    it('works the same in New York (8 March 2026: 02:00 jumps to 03:00)', () => {
      expect(utc('2026-03-08T02:30', 'America/New_York')).toBe('nonexistent');
      expect(utc('2026-03-08T03:00', 'America/New_York')).toBe('2026-03-08T07:00:00.000Z');
    });
  });

  describe('clocks go back (London, 25 October 2026: 02:00 falls back to 01:00)', () => {
    it('refuses a repeated time without an offset', () => {
      expect(utc('2026-10-25T01:00', 'Europe/London')).toBe('ambiguous');
      expect(utc('2026-10-25T01:30', 'Europe/London')).toBe('ambiguous');
    });

    it('accepts it when the offset says which one', () => {
      expect(utc('2026-10-25T01:30+01:00', 'Europe/London')).toBe('2026-10-25T00:30:00.000Z'); // first time
      expect(utc('2026-10-25T01:30+00:00', 'Europe/London')).toBe('2026-10-25T01:30:00.000Z'); // second time
    });

    it('refuses an offset that does not fit', () => {
      expect(utc('2026-10-25T01:30+02:00', 'Europe/London')).toBe('offset_mismatch');
      expect(utc('2026-12-20T10:30+05:00', 'Europe/London')).toBe('offset_mismatch');
    });

    it('accepts the minutes either side of the repeat without an offset', () => {
      expect(utc('2026-10-25T00:59', 'Europe/London')).toBe('2026-10-24T23:59:00.000Z');
      expect(utc('2026-10-25T02:00', 'Europe/London')).toBe('2026-10-25T02:00:00.000Z');
    });

    it('works the same in New York (1 November 2026: 02:00 falls back to 01:00)', () => {
      expect(utc('2026-11-01T01:30', 'America/New_York')).toBe('ambiguous');
      expect(utc('2026-11-01T01:30-04:00', 'America/New_York')).toBe('2026-11-01T05:30:00.000Z');
      expect(utc('2026-11-01T01:30-05:00', 'America/New_York')).toBe('2026-11-01T06:30:00.000Z');
    });
  });

  it('an offset is checked in zones without daylight saving too', () => {
    expect(utc('2026-12-20T10:30+04:00', 'Asia/Dubai')).toBe('2026-12-20T06:30:00.000Z');
    expect(utc('2026-12-20T10:30+03:00', 'Asia/Dubai')).toBe('offset_mismatch');
  });
});

describe('a calendar day as a UTC range (localDayRangeUtc)', () => {
  it('maps a normal day', () => {
    const { start, end } = localDayRangeUtc('2026-12-20', 'Asia/Dubai');
    expect(start.toISOString()).toBe('2026-12-19T20:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-20T20:00:00.000Z');
  });

  it('is 23 hours long when the clocks go forward and 25 when they go back', () => {
    const short = localDayRangeUtc('2026-03-29', 'Europe/London');
    expect(short.end.getTime() - short.start.getTime()).toBe(23 * 3_600_000);
    const long = localDayRangeUtc('2026-10-25', 'Europe/London');
    expect(long.end.getTime() - long.start.getTime()).toBe(25 * 3_600_000);
  });

  it('starts at the jump when the clock skips midnight (Havana, 8 March 2026: 00:00 jumps to 01:00)', () => {
    const { start, end } = localDayRangeUtc('2026-03-08', 'America/Havana');
    expect(start.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(end.getTime() - start.getTime()).toBe(23 * 3_600_000);
    // the next day starts right where this one ends, nothing is lost or counted twice
    expect(localDayRangeUtc('2026-03-09', 'America/Havana').start.toISOString()).toBe(end.toISOString());
  });

  it('days next to each other never overlap or leave a gap', () => {
    for (const zone of ['Europe/London', 'America/New_York', 'America/Havana', 'Asia/Dubai']) {
      for (const day of ['2026-03-07', '2026-03-28', '2026-10-24', '2026-10-31']) {
        const a = localDayRangeUtc(day, zone);
        const next = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) + 1));
        const b = localDayRangeUtc(next.toISOString().slice(0, 10), zone);
        expect(b.start.toISOString()).toBe(a.end.toISOString());
      }
    }
  });
});
