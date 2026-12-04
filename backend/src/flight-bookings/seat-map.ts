// FLT-28: seats are derived from the cabin capacity, 6 per row (A-F), the
// last row may be partial. Nothing is stored for the map itself.
const LETTERS = 'ABCDEF';

export function seatMap(totalSeats: number): string[] {
  return Array.from({ length: totalSeats }, (_, i) => `${Math.floor(i / LETTERS.length) + 1}${LETTERS[i % LETTERS.length]}`);
}

export function isValidSeat(totalSeats: number, seat: string): boolean {
  const m = /^([1-9]\d*)([A-F])$/.exec(seat);
  if (!m) return false;
  return (Number(m[1]) - 1) * LETTERS.length + LETTERS.indexOf(m[2]) < totalSeats;
}
