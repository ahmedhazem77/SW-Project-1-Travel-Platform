import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UsePipes,
} from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Types } from 'mongoose';
import { Auth, CurrentUser, OptionalAuth, Role } from '../common/auth-placeholders';
import type { AuthUser } from '../common/auth-placeholders';
import { ApiPaginatedResponse, Paginated } from '../common/pagination';
import { AppValidationPipe } from '../common/validation.pipe';
import { CommentsService } from './comments.service';
import { CommentContentDto, CommentDto, ListCommentsQueryDto } from './dto/comment.dto';

const POST_ID = { name: 'id', type: String, description: 'Post id', example: '6735f0c2a1b2c3d4e5f60700' };
const COMMENT_ID = { name: 'id', type: String, description: 'Comment id', example: '6736a1b2c3d4e5f607182930' };
const INVALID = { description: 'Invalid ObjectId or invalid input' };

/** Routes span /posts/:id/comments and /comments/:id, so no controller-level prefix. */
@ApiTags('Blog - Comments')
@Controller()
@UsePipes(AppValidationPipe)
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Post('posts/:id/comments')
  @Auth(Role.USER)
  @ApiOperation({
    summary: 'BLG-05: Comment on a published post',
    description:
      "Logged-in users. The post's author gets an in-app notification (post_commented), " +
      'except when commenting on their own post.',
  })
  @ApiParam(POST_ID)
  @ApiCreatedResponse({ type: CommentDto })
  @ApiBadRequestResponse(INVALID)
  @ApiNotFoundResponse({ description: 'Post not found, or not published/visible' })
  create(
    @Param('id', ParseObjectIdPipe) postId: Types.ObjectId,
    @CurrentUser() user: AuthUser,
    @Body() dto: CommentContentDto,
  ): Promise<CommentDto> {
    return this.comments.create(postId, user, dto);
  }

  @Get('posts/:id/comments')
  @OptionalAuth()
  @ApiOperation({
    summary: "BLG-05: List a post's comments (paginated)",
    description: 'Public for published posts. Hidden comments are visible only to their author or admins.',
  })
  @ApiParam(POST_ID)
  @ApiPaginatedResponse(CommentDto)
  @ApiBadRequestResponse(INVALID)
  @ApiNotFoundResponse({ description: 'Post not found (or a draft/hidden post of another user)' })
  list(
    @Param('id', ParseObjectIdPipe) postId: Types.ObjectId,
    @Query() query: ListCommentsQueryDto,
    @CurrentUser() user?: AuthUser,
  ): Promise<Paginated<CommentDto>> {
    return this.comments.list(postId, query, user);
  }

  @Patch('comments/:id')
  @Auth(Role.USER)
  @ApiOperation({
    summary: 'BLG-07: Edit own comment',
    description: 'Only while the comment and its post are visible. Sets editedAt.',
  })
  @ApiParam(COMMENT_ID)
  @ApiOkResponse({ type: CommentDto })
  @ApiBadRequestResponse(INVALID)
  @ApiForbiddenResponse({ description: 'Not the author, comment hidden, or post no longer public' })
  @ApiNotFoundResponse({ description: 'Comment not found' })
  update(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user: AuthUser,
    @Body() dto: CommentContentDto,
  ): Promise<CommentDto> {
    return this.comments.update(id, user, dto);
  }

  @Delete('comments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Auth(Role.USER)
  @ApiOperation({
    summary: 'BLG-07: Delete own comment',
    description: 'Allowed even if the post is no longer public or the comment was hidden.',
  })
  @ApiParam(COMMENT_ID)
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiBadRequestResponse(INVALID)
  @ApiForbiddenResponse({ description: 'Not the author' })
  @ApiNotFoundResponse({ description: 'Comment not found' })
  remove(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    return this.comments.remove(id, user);
  }
}
