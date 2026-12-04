import { Controller, Delete, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Types } from 'mongoose';
import { Auth, CurrentUser, Role } from '../common/auth-placeholders';
import type { AuthUser } from '../common/auth-placeholders';
import { LikeStatusDto } from './dto/like-status.dto';
import { LikesService } from './likes.service';

const ID_PARAM = {
  name: 'id',
  description: 'Post id',
  type: String,
  example: '6735f0c2a1b2c3d4e5f60700'
}

@ApiTags('Blog - Likes')
@Controller('posts')
export class LikesController {
  constructor(private readonly likes: LikesService) {}

  @Post(':id/like')
  @HttpCode(HttpStatus.CREATED)
  @Auth(Role.USER)
  @ApiOperation({ summary: 'BLG-06: Like a published post (at most once per user)' })
  @ApiParam(ID_PARAM)
  @ApiCreatedResponse({ type: LikeStatusDto })
  @ApiBadRequestResponse({ description: 'Invalid ObjectId' })
  @ApiNotFoundResponse({ description: 'Post not found, or not published/visible' })
  @ApiConflictResponse({ description: 'Already liked' })
  like(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user: AuthUser,
  ): Promise<LikeStatusDto> {
    return this.likes.like(id, user);
  }

  @Delete(':id/like')
  @Auth(Role.USER)
  @ApiOperation({ summary: 'BLG-06: Remove your like from a post' })
  @ApiParam(ID_PARAM)
  @ApiOkResponse({ type: LikeStatusDto })
  @ApiBadRequestResponse({ description: 'Invalid ObjectId' })
  @ApiNotFoundResponse({ description: 'Post not found/visible, or you have not liked it' })
  unlike(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user: AuthUser,
  ): Promise<LikeStatusDto> {
    return this.likes.unlike(id, user);
  }
}
