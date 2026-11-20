import { applyDecorators, Type } from '@nestjs/common';
import { ApiExtraModels, ApiOkResponse, getSchemaPath } from '@nestjs/swagger';
import { PaginationQueryDto } from './dto/pagination-query.dto';

/** Response shape for every paginated list endpoint. */
export interface Paginated<T> {
  data: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Number of documents to skip for the requested page. */
export function skipFor({ page, limit }: PaginationQueryDto): number {
  return (page - 1) * limit;
}

export function toPaginated<T>(
  data: T[],
  total: number,
  { page, limit }: PaginationQueryDto,
): Paginated<T> {
  return { data, page, limit, total, totalPages: Math.ceil(total / limit) };
}

/** Swagger: documents a 200 response of `Paginated<model>`. */
export function ApiPaginatedResponse<M extends Type<unknown>>(
  model: M,
  description = 'Paginated list',
) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiOkResponse({
      description,
      schema: {
        type: 'object',
        required: ['data', 'page', 'limit', 'total', 'totalPages'],
        properties: {
          data: { type: 'array', items: { $ref: getSchemaPath(model) } },
          page: { type: 'integer', example: 1 },
          limit: { type: 'integer', example: 10 },
          total: { type: 'integer', example: 42 },
          totalPages: { type: 'integer', example: 5 },
        },
      },
    }),
  );
}
