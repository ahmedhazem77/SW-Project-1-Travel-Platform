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
  UploadedFiles,
  UsePipes,
} from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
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
import { ImageUpload } from '../media/media.decorators';
import { IMAGES_PER_POST_MAX } from './blog.constants';
import { AttachItineraryDto } from './dto/attach-itinerary.dto';
import { CreatePostDto } from './dto/create-post.dto';
import { ListPostsQueryDto, MyPostsQueryDto } from './dto/list-posts-query.dto';
import { PostDetailDto, PostSummaryDto } from './dto/post-response.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { PostsService } from './posts.service';

const ID_PARAM = { name: 'id', description: 'Post id', example: '6735f0c2a1b2c3d4e5f60700' };
const INVALID_ID = { description: 'Invalid ObjectId or invalid input' };
const NOT_FOUND = { description: 'Post not found (or a draft/hidden post of another user)' };
const NOT_OWNER = { description: "Not the author, or the post was hidden by a moderator" };

@ApiTags('Blog - Posts')
@Controller('posts')
@UsePipes(AppValidationPipe)
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Post()
  @Auth(Role.USER)
  @ApiOperation({ summary: 'BLG-01: Create a blog post (draft or published)' })
  @ApiCreatedResponse({ type: PostDetailDto })
  @ApiBadRequestResponse(INVALID_ID)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePostDto): Promise<PostDetailDto> {
    return this.posts.create(user, dto);
  }

  @Get()
  @OptionalAuth()
  @ApiOperation({
    summary: 'BLG-02, BLG-09: List published posts (search, tag/author filter, sort, pagination)',
    description:
      'Public. Only published, non-hidden posts. Items contain an excerpt, not the full content. ' +
      'When logged in, each item also has likedByMe.',
  })
  @ApiPaginatedResponse(PostSummaryDto)
  @ApiBadRequestResponse({ description: 'Invalid query (e.g. limit > 50, sort=relevance without q)' })
  list(
    @Query() query: ListPostsQueryDto,
    @CurrentUser() user?: AuthUser,
  ): Promise<Paginated<PostSummaryDto>> {
    return this.posts.listPublic(query, user);
  }

  // Must stay ABOVE @Get(':id'), otherwise "mine" would be treated as an id.
  @Get('mine')
  @Auth(Role.USER)
  @ApiOperation({ summary: "BLG-03: List the caller's own posts, drafts included" })
  @ApiPaginatedResponse(PostSummaryDto)
  listMine(
    @CurrentUser() user: AuthUser,
    @Query() query: MyPostsQueryDto,
  ): Promise<Paginated<PostSummaryDto>> {
    return this.posts.listMine(user, query);
  }

  @Get(':id')
  @OptionalAuth()
  @ApiOperation({
    summary: 'BLG-02: Get one post',
    description: 'Public for published posts. Drafts and hidden posts are visible only to their author (404 for others).',
  })
  @ApiParam(ID_PARAM)
  @ApiOkResponse({ type: PostDetailDto })
  @ApiBadRequestResponse(INVALID_ID)
  @ApiNotFoundResponse(NOT_FOUND)
  findOne(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user?: AuthUser,
  ): Promise<PostDetailDto> {
    return this.posts.findOne(id, user);
  }

  @Patch(':id')
  @Auth(Role.USER)
  @ApiOperation({
    summary: 'BLG-04, BLG-08: Edit own post (title, content, status, tags)',
    description: 'Sending tags replaces the whole list. status "draft" unpublishes the post.',
  })
  @ApiParam(ID_PARAM)
  @ApiOkResponse({ type: PostDetailDto })
  @ApiBadRequestResponse(INVALID_ID)
  @ApiForbiddenResponse(NOT_OWNER)
  @ApiNotFoundResponse(NOT_FOUND)
  update(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdatePostDto,
  ): Promise<PostDetailDto> {
    return this.posts.update(id, user, dto);
  }

  @Patch(':id/itinerary')
  @Auth(Role.USER)
  @ApiOperation({
    summary: 'BLG-13: Attach one of your itineraries to your post, or detach it',
    description: 'Send {"itineraryId": "<id>"} to attach or {"itineraryId": null} to detach. ' +
      'A private itinerary attached to a post is visible only to its owner.',
  })
  @ApiParam(ID_PARAM)
  @ApiOkResponse({ type: PostDetailDto })
  @ApiBadRequestResponse(INVALID_ID)
  @ApiForbiddenResponse(NOT_OWNER)
  @ApiNotFoundResponse({ description: 'Post not found, or itinerary missing / not owned by the caller' })
  setItinerary(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user: AuthUser,
    @Body() dto: AttachItineraryDto,
  ): Promise<PostDetailDto> {
    return this.posts.setItinerary(id, user, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Auth(Role.USER)
  @ApiOperation({
    summary: 'BLG-04: Delete own post',
    description: 'Also deletes its images. The author may delete a post even if a moderator hid it.',
  })
  @ApiParam(ID_PARAM)
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiBadRequestResponse(INVALID_ID)
  @ApiForbiddenResponse({ description: 'Not the author' })
  @ApiNotFoundResponse(NOT_FOUND)
  remove(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    return this.posts.remove(id, user);
  }

  @Post(':id/images')
  @Auth(Role.USER)
  @ImageUpload('images', IMAGES_PER_POST_MAX)
  @ApiOperation({
    summary: 'BLG-10, GEN-08: Upload images to own post',
    description: `JPEG/PNG, max 5 MB each, at most ${IMAGES_PER_POST_MAX} images per post in total.`,
  })
  @ApiParam(ID_PARAM)
  @ApiCreatedResponse({ type: PostDetailDto })
  @ApiForbiddenResponse(NOT_OWNER)
  @ApiNotFoundResponse(NOT_FOUND)
  @ApiConflictResponse({ description: 'Post changed during upload (limit reached concurrently)' })
  addImages(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user: AuthUser,
    @UploadedFiles() files: Express.Multer.File[],
  ): Promise<PostDetailDto> {
    return this.posts.addImages(id, user, files);
  }

  @Delete(':id/images/:imageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Auth(Role.USER)
  @ApiOperation({ summary: 'BLG-10: Remove an image from own post (deletes the file too)' })
  @ApiParam(ID_PARAM)
  @ApiParam({ name: 'imageId', description: 'Image id from the post\'s images[].id' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiBadRequestResponse(INVALID_ID)
  @ApiForbiddenResponse(NOT_OWNER)
  @ApiNotFoundResponse({ description: 'Post or image not found' })
  removeImage(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Param('imageId', ParseObjectIdPipe) imageId: Types.ObjectId,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    return this.posts.removeImage(id, imageId, user);
  }
}
