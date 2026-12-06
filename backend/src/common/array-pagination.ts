import type { Response } from 'express';
import type { PaginationQueryDto } from './dto/pagination-query.dto';

// Array-shaped endpoints retain their JSON contract; clients use headers for pagination.
export const arrayPageHeaders = {
  'X-Page': { schema: { type: 'integer' } },
  'X-Page-Size': { schema: { type: 'integer' } },
  'X-Total-Count': { schema: { type: 'integer' } },
  'X-Total-Pages': { schema: { type: 'integer' } },
};

export function paginateArray<T>(rows: T[], { page, limit }: PaginationQueryDto, res: Response): T[] {
  res.setHeader('X-Page', page);
  res.setHeader('X-Page-Size', limit);
  res.setHeader('X-Total-Count', rows.length);
  res.setHeader('X-Total-Pages', Math.ceil(rows.length / limit));
  return rows.slice((page - 1) * limit, page * limit);
}
