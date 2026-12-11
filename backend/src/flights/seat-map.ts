import { CabinClass } from './schemas/flight.schema';

// FLT-28. Seats are not stored one by one on the flight: a cabin with N seats
// has seats numbered row by row, so the layout is the same on every call and
// does not move when other cabins change size. Row numbers restart in each cabin.
const COLUMNS: Record<CabinClass, string[]> = {
  [CabinClass.FIRST]: ['A', 'C', 'D', 'F'],
  [CabinClass.BUSINESS]: ['A', 'C', 'D', 'F'],
  [CabinClass.PREMIUM_ECONOMY]: ['A', 'B', 'C', 'D', 'E', 'F'],
  [CabinClass.ECONOMY]: ['A', 'B', 'C', 'D', 'E', 'F'],
};

export function seatColumns(cabin: CabinClass): string[] {
  return COLUMNS[cabin];
}

export function seatLabels(cabin: CabinClass, totalSeats: number): string[] {
  const cols = COLUMNS[cabin];
  return Array.from({ length: totalSeats }, (_, i) => `${Math.floor(i / cols.length) + 1}${cols[i % cols.length]}`);
}

export function isSeatInCabin(cabin: CabinClass, totalSeats: number, seat: string): boolean {
  const m = /^([1-9]\d{0,3})([A-Z])$/.exec(seat);
  if (!m) return false;
  const cols = COLUMNS[cabin];
  const col = cols.indexOf(m[2]);
  return col >= 0 && (Number(m[1]) - 1) * cols.length + col < totalSeats;
}
