import { qualifyingPrice } from './hotel-search.service';
it('uses the cheapest room that can join a feasible whole selection', () => {
  const rooms = [
    { occupancy: 1, nightlyPrice: 1 },
    { occupancy: 2, nightlyPrice: 20 },
    { occupancy: 4, nightlyPrice: 30 },
  ];
  expect(qualifyingPrice(rooms, 2, 6)).toBe(20);
  expect(qualifyingPrice(rooms, 2, 7)).toBeNull();
  expect(qualifyingPrice(rooms, 4, 1)).toBeNull();
  expect(qualifyingPrice(rooms, 1, 4)).toBe(30);
});
