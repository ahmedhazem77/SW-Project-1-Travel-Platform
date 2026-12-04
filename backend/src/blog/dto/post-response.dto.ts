import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PublicAuthorDto } from '../../common/user-directory';
import { PostStatus } from '../schemas/post.schema';

export class PostImageDto {
  @ApiProperty({ example: '6735f0c2a1b2c3d4e5f60718' })
  id: string;

  @ApiProperty({ example: '/api/media/3f1c2b9e-8d7a-4c1e-9b2f-0a1b2c3d4e5f.jpg' })
  url: string;

  @ApiProperty({ example: 'image/jpeg' })
  mimeType: string;

  @ApiProperty({ example: 204800 })
  size: number;

  @ApiProperty({ example: '2026-11-14T10:30:00.000Z' })
  uploadedAt: Date;
}

/** Fields shared by list items and full posts. */
class PostBaseDto {
  @ApiProperty({ example: '6735f0c2a1b2c3d4e5f60700' })
  id: string;

  @ApiProperty({ example: '5 Days in Cairo on a Budget' })
  title: string;

  @ApiProperty({ type: PublicAuthorDto })
  author: PublicAuthorDto;

  @ApiProperty({ enum: PostStatus })
  status: PostStatus;

  @ApiProperty({ type: [String], example: ['egypt', 'budget-travel'] })
  tags: string[];

  @ApiProperty({ type: [PostImageDto] })
  images: PostImageDto[];

  @ApiProperty({ example: 12 })
  likeCount: number;

  @ApiProperty({ example: 3, description: 'Number of visible comments' })
  commentCount: number;

  @ApiPropertyOptional({
    description: 'Only when the caller is logged in: whether they liked this post',
    example: false,
  })
  likedByMe?: boolean;

  @ApiPropertyOptional({
    description: 'Only shown to the author: true when an admin has hidden the post',
    example: false,
  })
  isHidden?: boolean;

  @ApiProperty({ nullable: true, type: Date, example: '2026-11-14T10:30:00.000Z' })
  publishedAt: Date | null;

  @ApiProperty({ example: '2026-11-13T18:05:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-11-14T10:30:00.000Z' })
  updatedAt: Date;
}

/** List item: excerpt instead of full content. */
export class PostSummaryDto extends PostBaseDto {
  @ApiProperty({ description: 'First 200 characters of the content', example: 'Day 1: the Pyramids of Giza...' })
  excerpt: string;
}

export class PostItineraryDto {
  @ApiProperty({ example: '6735f0c2a1b2c3d4e5f60800' })
  id: string;

  @ApiProperty({ example: 'Cairo and Luxor' })
  title: string;

  @ApiProperty({ example: '2026-12-20T00:00:00.000Z' })
  startDate: Date;

  @ApiProperty({ enum: ['private', 'public'] })
  visibility: string;
}

/** Full post (GET /posts/:id and write responses). */
export class PostDetailDto extends PostBaseDto {
  @ApiPropertyOptional({
    type: PostItineraryDto,
    description: 'BLG-13: attached itinerary summary; omitted if none, or the viewer cannot read it (private)',
  })
  itinerary?: PostItineraryDto;

  @ApiProperty({ example: 'Day 1: the Pyramids of Giza. Go early to avoid the crowds...' })
  content: string;
}

export class TagCountDto {
  @ApiProperty({ example: 'egypt' })
  tag: string;

  @ApiProperty({ example: 14, description: 'Number of visible published posts with this tag' })
  count: number;
}

export class AuthorItineraryDto {
  @ApiProperty({ example: '6735f0c2a1b2c3d4e5f60800' })
  id: string;

  @ApiProperty({ example: 'Cairo and Luxor' })
  title: string;

  @ApiProperty({ example: '2026-12-20T00:00:00.000Z' })
  startDate: Date;
}

export class AuthorProfileDto {
  @ApiProperty({ type: PublicAuthorDto })
  author: PublicAuthorDto;

  @ApiProperty({ type: [AuthorItineraryDto], description: "BLG-12: the author's public itineraries, newest first (max 20)" })
  itineraries: AuthorItineraryDto[];

  @ApiProperty({ example: 7, description: 'Number of visible published posts' })
  publishedPostCount: number;

  @ApiProperty({ type: [PostSummaryDto] })
  data: PostSummaryDto[];

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({ example: 7 })
  total: number;

  @ApiProperty({ example: 1 })
  totalPages: number;
}
