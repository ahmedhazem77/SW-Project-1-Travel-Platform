import { isValidSeat, seatMap } from './seat-map';

describe('seat map (FLT-28)', () => {
  it('has exactly as many seats as the cabin capacity', () => {
    for (const total of [1, 5, 6, 7, 180, 301]) expect(seatMap(total)).toHaveLength(total);
  });

  it('uses rows of A-F and a partial last row', () => {
    expect(seatMap(8)).toEqual(['1A', '1B', '1C', '1D', '1E', '1F', '2A', '2B']);
  });

  it('validates seats against the map', () => {
    expect(isValidSeat(8, '2B')).toBe(true);
    expect(isValidSeat(8, '2C')).toBe(false);
    expect(isValidSeat(8, '0A')).toBe(false);
    expect(isValidSeat(8, '1a')).toBe(false);
    expect(isValidSeat(8, 'junk')).toBe(false);
  });
});
