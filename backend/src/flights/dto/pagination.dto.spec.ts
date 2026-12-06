import { validateSync } from 'class-validator';
import { PaginationQueryDto } from './pagination.dto';

// GEN-05: every list paginates with a default page size of 10.
describe('PaginationQueryDto', () => {
  it('defaults to page 1 with 10 items per page', () => {
    const dto = new PaginationQueryDto();
    expect(dto.page).toBe(1);
    expect(dto.limit).toBe(10);
  });

  it('rejects public page sizes above ten', () => {
    const dto = new PaginationQueryDto();
    dto.limit = 11;
    expect(validateSync(dto).some((error) => error.property === 'limit')).toBe(true);
  });
});
