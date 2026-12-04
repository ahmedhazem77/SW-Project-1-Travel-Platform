import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsMongoId, IsOptional, IsString, Length, Matches } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { TAG_MAX, TAG_MIN, TAG_PATTERN } from '../blog.constants';
import { PostStatus } from '../schemas/post.schema';
import { normalizeTag, trimString } from './tag.transform';

export enum PostSort {
  NEWEST = 'newest',
  OLDEST = 'oldest',
  MOST_LIKED = 'most_liked',
  MOST_COMMENTED = 'most_commented',
  /** Interaction score (likes + comments) descending, newest first as the tie-breaker (BLG-09). */
  POPULAR = 'popular',
}

/** Query for GET /tags/:tag/posts and GET /authors/:id (no search/filter, just sort). */
export class SortedPostsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: [PostSort.NEWEST, PostSort.OLDEST, PostSort.MOST_LIKED, PostSort.MOST_COMMENTED],
    default: PostSort.NEWEST,
  })
  @IsOptional()
  @IsEnum(PostSort)
  sort?: PostSort;
}

/** Query for GET /posts (BLG-02, BLG-09). */
export class ListPostsQueryDto extends SortedPostsQueryDto {
  @ApiPropertyOptional({
    description: 'Keyword search (partial, case-insensitive) in title, tags and author name',
    example: 'pyramids',
    maxLength: 100,
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Length(1, 100)
  q?: string;

  @ApiPropertyOptional({ description: 'Only posts with this tag', example: 'egypt' })
  @IsOptional()
  @Transform(({ value }) => normalizeTag(value))
  @IsString()
  @Length(TAG_MIN, TAG_MAX)
  @Matches(TAG_PATTERN, { message: 'tag may only contain a-z, 0-9 and single hyphens' })
  tag?: string;

  @ApiPropertyOptional({ description: 'Only posts by this author (User id)', example: '507f1f77bcf86cd799439011' })
  @IsOptional()
  @IsMongoId()
  author?: string;

  @ApiPropertyOptional({
    enum: PostSort,
    description: 'Default: "popular" (likes + comments, newest first on ties) when q is given, otherwise "newest".',
  })
  @IsOptional()
  @IsEnum(PostSort)
  declare sort?: PostSort;
}

export enum MyPostsSort {
  NEWEST = 'newest',
  OLDEST = 'oldest',
  RECENTLY_UPDATED = 'recently_updated',
}

/** Query for GET /posts/mine (BLG-03). */
export class MyPostsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: PostStatus, description: 'Only drafts or only published posts' })
  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;

  @ApiPropertyOptional({ enum: MyPostsSort, default: MyPostsSort.NEWEST })
  @IsOptional()
  @IsEnum(MyPostsSort)
  sort?: MyPostsSort;
}
