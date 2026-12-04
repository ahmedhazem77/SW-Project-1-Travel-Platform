import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { PublicAuthorDto } from '../../common/user-directory';

/** Review limits agreed with the team (the project PDF sets no values). */
export const RATING_MIN = 1;
export const RATING_MAX = 5;
export const REVIEW_COMMENT_MIN = 10;
export const REVIEW_COMMENT_MAX = 1000;
export const REVIEW_REPLY_MAX = 1000;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** POST /hotel-bookings/:id/review */
export class CreateReviewDto {
  @ApiProperty({ minimum: RATING_MIN, maximum: RATING_MAX, example: 5, description: 'Whole number 1-5' })
  @IsInt()
  @Min(RATING_MIN)
  @Max(RATING_MAX)
  rating: number;

  @ApiPropertyOptional({
    minLength: REVIEW_COMMENT_MIN,
    maxLength: REVIEW_COMMENT_MAX,
    example: 'Spotless room, friendly staff and a great view of the Nile.',
    description: 'Optional (rating-only reviews are allowed). When sent, 10-1000 characters.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(REVIEW_COMMENT_MIN, REVIEW_COMMENT_MAX)
  comment?: string;
}

/** POST /reviews/:id/reply (HTL-26) */
export class ReplyReviewDto {
  @ApiProperty({ minLength: 1, maxLength: REVIEW_REPLY_MAX, example: 'Thank you for staying with us!' })
  @Transform(trim)
  @IsString()
  @Length(1, REVIEW_REPLY_MAX)
  text: string;
}

/** The hotel's reply to a review. */
export class ReviewReplyDto {
  @ApiProperty({ example: 'Thank you for staying with us!' })
  text: string;

  @ApiProperty({ example: '6738d1e2f3a4b5c6d7e8f901', description: 'The replying hotel moderator' })
  moderatorId: string;

  @ApiProperty({ example: '2026-11-15T09:00:00.000Z' })
  at: Date;
}

/** PATCH /reviews/:id: rating and/or comment. */
export class UpdateReviewDto extends PartialType(CreateReviewDto) {}

export enum ReviewSort {
  NEWEST = 'newest',
  HIGHEST = 'highest',
  LOWEST = 'lowest',
}

/** GET /hotels/:id/reviews */
export class ListReviewsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ReviewSort, default: ReviewSort.NEWEST })
  @IsOptional()
  @IsEnum(ReviewSort)
  sort?: ReviewSort;
}

/** Public review. Never contains the booking id, rooms or price. */
export class ReviewDto {
  @ApiProperty({ example: '6738c1d2e3f4a5b6c7d8e9f0' })
  id: string;

  @ApiProperty({ example: '6738a1b2c3d4e5f6a7b8c9d0' })
  hotelId: string;

  @ApiProperty({ type: PublicAuthorDto })
  reviewer: PublicAuthorDto;

  @ApiProperty({ example: 5, minimum: 1, maximum: 5 })
  rating: number;

  @ApiProperty({ example: 'Spotless room, friendly staff and a great view of the Nile.', description: 'Empty string for a rating-only review' })
  comment: string;

  @ApiProperty({ example: '2026-10', description: 'Month of the stay (checkout), YYYY-MM' })
  stayMonth: string;

  @ApiProperty({ example: '2026-11-14T10:30:00.000Z' })
  createdAt: Date;

  @ApiProperty({ nullable: true, type: Date, description: 'Set if the reviewer edited the review', example: null })
  editedAt: Date | null;

  @ApiProperty({ type: ReviewReplyDto, nullable: true, description: "The hotel's reply, if any" })
  reply: ReviewReplyDto | null;
}

/** Rating of one hotel: average of visible reviews (1 decimal), null when there are none. */
export class HotelRatingDto {
  @ApiProperty({ type: Number, nullable: true, example: 4.3 })
  average: number | null;

  @ApiProperty({ example: 3 })
  count: number;
}
