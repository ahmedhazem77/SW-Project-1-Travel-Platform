import { validate } from 'class-validator';
import { CreateItineraryDto } from './create-itinerary.dto';

describe('CreateItineraryDto', () => {
  it('reports invalid title and country fields before persistence', async () => {
    const dto = Object.assign(new CreateItineraryDto(), {
      title: 'T'.repeat(101),
      startDate: '2026-12-10',
      countryIds: [],
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['title', 'countryIds']),
    );
    expect(errors.find((error) => error.property === 'title')?.constraints)
      .toBeDefined();
    expect(errors.find((error) => error.property === 'countryIds')?.constraints)
      .toBeDefined();
  });

  it('requires country IDs on itinerary creation', async () => {
    const dto = Object.assign(new CreateItineraryDto(), {
      title: 'Italy trip',
      startDate: '2026-12-10',
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toContain('countryIds');
  });
});
