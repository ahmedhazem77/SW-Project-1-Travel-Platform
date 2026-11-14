import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  Matches,
} from 'class-validator';
import {
  CONTENT_MAX,
  CONTENT_MIN,
  TAG_MAX,
  TAG_MIN,
  TAG_PATTERN,
  TAGS_MAX,
  TITLE_MAX,
  TITLE_MIN,
} from '../blog.constants';
import { PostStatus } from '../schemas/post.schema';
import { normalizeTags, trimString } from './tag.transform';

export class CreatePostDto {
  @ApiProperty({ minLength: TITLE_MIN, maxLength: TITLE_MAX, example: '5 Days in Cairo on a Budget' })
  @Transform(trimString)
  @IsString()
  @Length(TITLE_MIN, TITLE_MAX)
  title: string;

  @ApiProperty({
    minLength: CONTENT_MIN,
    maxLength: CONTENT_MAX,
    description: 'Plain text or Markdown. Stored as-is and never treated as HTML by the API.',
    example: 'Day 1: the Pyramids of Giza. Go early to avoid the crowds...',
  })
  @Transform(trimString)
  @IsString()
  @Length(CONTENT_MIN, CONTENT_MAX)
  content: string;

  @ApiPropertyOptional({ enum: PostStatus, default: PostStatus.DRAFT })
  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;

  @ApiPropertyOptional({
    type: [String],
    maxItems: TAGS_MAX,
    description: `Up to ${TAGS_MAX} tags, ${TAG_MIN}-${TAG_MAX} chars, a-z 0-9 and "-". Trimmed, lowercased and de-duplicated.`,
    example: ['egypt', 'budget-travel'],
  })
  @IsOptional()
  @Transform(({ value }) => normalizeTags(value))
  @IsArray()
  @ArrayMaxSize(TAGS_MAX)
  @IsString({ each: true })
  @Length(TAG_MIN, TAG_MAX, { each: true })
  @Matches(TAG_PATTERN, {
    each: true,
    message: 'each tag may only contain a-z, 0-9 and single hyphens between words',
  })
  tags?: string[];
}
