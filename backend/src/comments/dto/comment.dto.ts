import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, Length } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { PublicAuthorDto } from '../../common/user-directory';

/** Comment limits agreed with the team (the project PDF sets no values). */
export const COMMENT_MIN = 1;
export const COMMENT_MAX = 500;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Body for creating AND editing a comment (editing replaces the content). */
export class CommentContentDto {
  @ApiProperty({
    minLength: COMMENT_MIN,
    maxLength: COMMENT_MAX,
    example: 'Great tips! How much was the Nile cruise?',
  })
  @Transform(trim)
  @IsString()
  @Length(COMMENT_MIN, COMMENT_MAX)
  content: string;
}

export enum CommentSort {
  OLDEST = 'oldest',
  NEWEST = 'newest',
}

export class ListCommentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: CommentSort, default: CommentSort.OLDEST })
  @IsOptional()
  @IsEnum(CommentSort)
  sort?: CommentSort;
}

export class CommentDto {
  @ApiProperty({ example: '6736a1b2c3d4e5f607182930' })
  id: string;

  @ApiProperty({ example: '6735f0c2a1b2c3d4e5f60700' })
  postId: string;

  @ApiProperty({ type: PublicAuthorDto })
  author: PublicAuthorDto;

  @ApiProperty({ example: 'Great tips! How much was the Nile cruise?' })
  content: string;

  @ApiPropertyOptional({ description: 'Only shown to the author: true when a moderator hid the comment', example: true })
  isHidden?: boolean;

  @ApiProperty({ nullable: true, type: Date, description: 'Set if the author edited the comment', example: null })
  editedAt: Date | null;

  @ApiProperty({ example: '2026-11-14T10:30:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-11-14T10:30:00.000Z' })
  updatedAt: Date;
}
