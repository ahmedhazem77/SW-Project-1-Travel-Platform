import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';

import { AddDayDto } from './add-day.dto';
import { UpdateDayDto } from './update-day.dto';

const cityId = '507f1f77bcf86cd799439011';

describe('day DTO notes length', () => {
  it('accepts notes up to the maximum length', async () => {
    const dto = plainToInstance(AddDayDto, { cityId, notes: 'a'.repeat(2000) });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects add-day notes over the maximum length', async () => {
    const dto = plainToInstance(AddDayDto, { cityId, notes: 'a'.repeat(2001) });
    expect(await validate(dto)).toHaveLength(1);
  });

  it('rejects update-day notes over the maximum length', async () => {
    const dto = plainToInstance(UpdateDayDto, { notes: 'a'.repeat(2001) });
    expect(await validate(dto)).toHaveLength(1);
  });
});
