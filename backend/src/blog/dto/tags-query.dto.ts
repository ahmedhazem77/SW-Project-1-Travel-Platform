import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

/** GET /tags: popular tags, most used first. Only page/limit. */
export class TagsQueryDto extends PaginationQueryDto {}
