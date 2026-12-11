import { Controller, Get, Param, Query, UsePipes } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Types } from 'mongoose';
import { CurrentUser, OptionalAuth } from '../common/auth-placeholders';
import type { AuthUser } from '../common/auth-placeholders';
import { AppValidationPipe } from '../common/validation.pipe';
import { AuthorProfileQueryDto } from './dto/list-posts-query.dto';
import { AuthorProfileDto } from './dto/post-response.dto';
import { PostsService } from './posts.service';

@ApiTags('Blog - Authors')
@Controller('authors')
@UsePipes(AppValidationPipe)
export class AuthorsController {
  constructor(private readonly posts: PostsService) {}

  @Get(':id')
  @OptionalAuth()
  @ApiOperation({
    summary: 'BLG-12: Public author page with published posts and public itineraries',
    description:
      'Public. Returns display name, avatar and member-since date only (never email). ' +
      'When logged in, each post also has likedByMe. ' +
      'Until Member 1\'s users exist, an unknown id returns an empty profile instead of 404.',
  })
  @ApiParam({ name: 'id', type: String, description: 'Author (User) id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({ type: AuthorProfileDto })
  @ApiBadRequestResponse({ description: 'Invalid ObjectId or query' })
  @ApiNotFoundResponse({
    description:
      "Unknown author. Not returned yet: until Member 1's User model exists, an unknown id returns an empty profile.",
  })
  profile(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Query() query: AuthorProfileQueryDto,
    @CurrentUser() user?: AuthUser,
  ): Promise<AuthorProfileDto> {
    return this.posts.authorProfile(id, query, user);
  }
}
