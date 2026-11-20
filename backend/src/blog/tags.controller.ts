import { Controller, Get, Param, Query, UsePipes } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { CurrentUser, OptionalAuth } from '../common/auth-placeholders';
import type { AuthUser } from '../common/auth-placeholders';
import { ApiPaginatedResponse, Paginated } from '../common/pagination';
import { AppValidationPipe } from '../common/validation.pipe';
import { SortedPostsQueryDto } from './dto/list-posts-query.dto';
import { PostSummaryDto, TagCountDto } from './dto/post-response.dto';
import { TagsQueryDto } from './dto/tags-query.dto';
import { TagParamPipe } from './pipes/tag-param.pipe';
import { PostsService } from './posts.service';

@ApiTags('Blog - Tags')
@Controller('tags')
@UsePipes(AppValidationPipe)
export class TagsController {
  constructor(private readonly posts: PostsService) {}

  @Get()
  @ApiOperation({
    summary: 'BLG-08: List tags in use, most popular first',
    description: 'Public. Counts only published, non-hidden posts.',
  })
  @ApiPaginatedResponse(TagCountDto)
  list(@Query() query: TagsQueryDto): Promise<Paginated<TagCountDto>> {
    return this.posts.listTags(query);
  }

  @Get(':tag/posts')
  @OptionalAuth()
  @ApiOperation({
    summary: 'BLG-08: List published posts with a tag',
    description: 'Public. When logged in, each item also has likedByMe.',
  })
  @ApiParam({ name: 'tag', example: 'egypt' })
  @ApiPaginatedResponse(PostSummaryDto)
  @ApiBadRequestResponse({ description: 'Invalid tag or query' })
  listByTag(
    @Param('tag', TagParamPipe) tag: string,
    @Query() query: SortedPostsQueryDto,
    @CurrentUser() user?: AuthUser,
  ): Promise<Paginated<PostSummaryDto>> {
    return this.posts.listByTag(tag, query, user);
  }
}
