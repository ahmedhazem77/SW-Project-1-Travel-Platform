import type { AvailabilityRecord } from './schemas/room-availability.schema';
export function isBookable(
  ranges: readonly AvailabilityRecord[],
  roomId: string,
  night: string,
): boolean {
  const matches = ranges.filter(
    (r) => r.roomId.toString() === roomId && r.start <= night && r.end > night,
  );
  return (
    matches.some((r) => r.kind === 'bookable') &&
    !matches.some((r) => r.kind === 'blocked')
  );
}
