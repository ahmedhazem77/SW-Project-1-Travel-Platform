/**
 * Formats an instant in an airport's own IANA time zone, using Node's built-in
 * Intl (no package). Daylight-saving time is handled by the time zone database:
 * London is UTC+00:00 in December and UTC+01:00 in July.
 */
export interface LocalTime {
  /** Local wall-clock time, "YYYY-MM-DDTHH:mm" (no offset). */
  local: string;
  /** Offset from UTC at that instant, e.g. "+02:00". */
  utcOffset: string;
  /** e.g. "14:30, Tue 1 Dec 2026 (Africa/Cairo, UTC+02:00)" */
  display: string;
}

export function toLocalTime(instant: Date, timeZone: string): LocalTime {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'longOffset',
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  // "GMT+02:00" -> "+02:00"; a zero offset may be printed as just "GMT".
  const utcOffset = parts.timeZoneName === 'GMT' ? '+00:00' : parts.timeZoneName.replace('GMT', '');
  const month = new Intl.DateTimeFormat('en-GB', { timeZone, month: 'short' }).format(instant);
  const time = `${parts.hour}:${parts.minute}`;
  return {
    local: `${parts.year}-${parts.month}-${parts.day}T${time}`,
    utcOffset,
    display: `${time}, ${parts.weekday} ${Number(parts.day)} ${month} ${parts.year} (${timeZone}, UTC${utcOffset})`,
  };
}
