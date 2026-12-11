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
  Put,
  Query,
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
import { CreateReviewDto, ReplyReviewDto, ListReviewsQueryDto, ReviewDto, UpdateReviewDto } from './dto/review.dto';
import { ReviewsService } from './reviews.service';

const INVALID = { description: 'Invalid ObjectId or invalid input' };

/**
 * Hotel reviews. /hotel-bookings and /hotels are Member 3's prefixes, so these
 * routes live in Member 6's own controller (no controller-level prefix).
 */
@ApiTags('Hotel Reviews')
@Controller()
@UsePipes(AppValidationPipe)
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Post('hotel-bookings/:id/review')
  @Auth(Role.USER)
  @ApiOperation({
    summary: 'HTL-23: Review a completed hotel stay (booking owner only, one review per booking)',
  })
  @ApiParam({ name: 'id', type: String, description: 'Hotel booking id', example: '6738b1c2d3e4f5a6b7c8d9e0' })
  @ApiCreatedResponse({ type: ReviewDto })
  @ApiBadRequestResponse(INVALID)
  @ApiForbiddenResponse({ description: 'Stay not completed (pending, confirmed, expired or cancelled)' })
  @ApiNotFoundResponse({ description: 'Booking not found or not yours' })
  @ApiConflictResponse({ description: 'This booking already has a review' })
  create(
    @Param('id', ParseObjectIdPipe) bookingId: Types.ObjectId,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateReviewDto,
  ): Promise<ReviewDto> {
    return this.reviews.create(bookingId, user, dto);
  }

  @Get('hotel-bookings/:id/review')
  @Auth(Role.USER)
  @ApiOperation({ summary: "HTL-23: Read the caller's own review of a hotel booking" })
  @ApiParam({ name: 'id', type: String, description: 'Hotel booking id', example: '6738b1c2d3e4f5a6b7c8d9e0' })
  @ApiOkResponse({ type: ReviewDto })
  @ApiBadRequestResponse(INVALID)
  @ApiNotFoundResponse({ description: 'No review by the caller for this booking' })
  findMine(
    @Param('id', ParseObjectIdPipe) bookingId: Types.ObjectId,
    @CurrentUser() user: AuthUser,
  ): Promise<ReviewDto> {
    return this.reviews.findMine(bookingId, user);
  }

  @Get('hotels/:id/reviews')
  @ApiOperation({
    summary: "HTL-24: List a hotel's reviews (public, paginated, newest | highest | lowest)",
  })
  @ApiParam({ name: 'id', type: String, description: 'Hotel id', example: '6738a1b2c3d4e5f6a7b8c9d0' })
  @ApiPaginatedResponse(ReviewDto)
  @ApiBadRequestResponse(INVALID)
  @ApiNotFoundResponse({ description: 'Hotel not found' })
  list(
    @Param('id', ParseObjectIdPipe) hotelId: Types.ObjectId,
    @Query() query: ListReviewsQueryDto,
  ): Promise<Paginated<ReviewDto>> {
    return this.reviews.listForHotel(hotelId, query);
  }

  @Get('reviews/:id')
  @OptionalAuth()
  @ApiOperation({ summary: 'GEN-10: Read a review; hidden reviews are author/admin only' })
  @ApiParam({ name: 'id', type: String, description: 'Review id' })
  @ApiOkResponse({ type: ReviewDto })
  @ApiBadRequestResponse(INVALID)
  @ApiNotFoundResponse({ description: 'Review not found or hidden' })
  findOne(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user?: AuthUser,
  ): Promise<ReviewDto> {
    return this.reviews.findOne(id, user);
  }

  @Patch('reviews/:id')
  @Auth(Role.USER)
  @ApiOperation({ summary: 'HTL-23: Edit own review (rating and/or comment)' })
  @ApiParam({ name: 'id', type: String, description: 'Review id' })
  @ApiOkResponse({ type: ReviewDto })
  @ApiBadRequestResponse(INVALID)
  @ApiForbiddenResponse({ description: 'Not the author, or hidden by a moderator' })
  @ApiNotFoundResponse({ description: 'Review not found' })
  update(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateReviewDto,
  ): Promise<ReviewDto> {
    return this.reviews.update(id, user, dto);
  }

  @Put('reviews/:id/reply')
  @Auth(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-26: Assigned hotel moderator replies to a review (replaces any earlier reply)' })
  @ApiParam({ name: 'id', type: String, description: 'Review id' })
  @ApiOkResponse({ type: ReviewDto })
  @ApiBadRequestResponse(INVALID)
  @ApiForbiddenResponse({ description: 'Not assigned to the review\'s hotel' })
  @ApiNotFoundResponse({ description: 'Review not found or hidden' })
  reply(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user: AuthUser,
    @Body() dto: ReplyReviewDto,
  ): Promise<ReviewDto> {
    return this.reviews.setReply(id, user, dto.text);
  }

  @Delete('reviews/:id/reply')
  @Auth(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-26: Assigned hotel moderator removes their reply' })
  @ApiParam({ name: 'id', type: String, description: 'Review id' })
  @ApiOkResponse({ type: ReviewDto })
  @ApiForbiddenResponse({ description: 'Not assigned to the review\'s hotel' })
  @ApiNotFoundResponse({ description: 'Review not found or hidden' })
  removeReply(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: AuthUser): Promise<ReviewDto> {
    return this.reviews.setReply(id, user, null);
  }

  @Delete('reviews/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Auth(Role.USER)
  @ApiOperation({
    summary: 'HTL-23: Delete own review',
    description: 'The booking can then be reviewed again.',
  })
  @ApiParam({ name: 'id', type: String, description: 'Review id' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiBadRequestResponse(INVALID)
  @ApiForbiddenResponse({ description: 'Not the author' })
  @ApiNotFoundResponse({ description: 'Review not found' })
  remove(@Param('id', ParseObjectIdPipe) id: Types.ObjectId, @CurrentUser() user: AuthUser): Promise<void> {
    return this.reviews.remove(id, user);
  }
}
