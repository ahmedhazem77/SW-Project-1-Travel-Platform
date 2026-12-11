import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsMongoId, IsOptional, IsString, Length, ValidateIf } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { PublicAuthorDto } from '../../common/user-directory';
import {
  ModerationAction,
  REPORT_DESCRIPTION_MAX,
  ReportCloseReason,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  RESOLUTION_NOTE_MAX,
} from '../reports.constants';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// ------------------------------------------------------------------ requests

/** POST /reports */
export class CreateReportDto {
  @ApiProperty({ enum: ReportTargetType, example: ReportTargetType.POST })
  @IsEnum(ReportTargetType)
  targetType: ReportTargetType;

  @ApiProperty({ example: '6735f0c2a1b2c3d4e5f60700', description: 'Id of the post, comment, review or itinerary' })
  @IsMongoId()
  targetId: string;
  @ApiProperty({ enum: ReportReason, example: ReportReason.SPAM })
  @IsEnum(ReportReason)
  reason: ReportReason;

  @ApiPropertyOptional({
    maxLength: REPORT_DESCRIPTION_MAX,
    description: 'Required when reason is "other"',
    example: 'This post advertises a fake travel agency.',
  })
  @Transform(trim)
  @ValidateIf((o: CreateReportDto) => o.reason === ReportReason.OTHER || o.description !== undefined)
  @IsString({ message: 'description is required when reason is "other"' })
  @Length(1, REPORT_DESCRIPTION_MAX)
  description?: string;
}

/** GET /reports/mine */
export class MyReportsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ReportStatus })
  @IsOptional()
  @IsEnum(ReportStatus)
  status?: ReportStatus;
}

export enum ReportSort {
  NEWEST = 'newest',
  OLDEST = 'oldest',
}

/**
 * Filters for ModerationService.listReports. Member 1 can use this class
 * directly as the @Query() DTO of GET /admin/reports.
 */
export class ListReportsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ReportStatus, example: ReportStatus.PENDING })
  @IsOptional()
  @IsEnum(ReportStatus)
  status?: ReportStatus;

  @ApiPropertyOptional({ enum: ReportTargetType })
  @IsOptional()
  @IsEnum(ReportTargetType)
  targetType?: ReportTargetType;

  @ApiPropertyOptional({ enum: ReportReason })
  @IsOptional()
  @IsEnum(ReportReason)
  reason?: ReportReason;

  @ApiPropertyOptional({ description: 'Only reports about this content id' })
  @IsOptional()
  @IsMongoId()
  targetId?: string;

  @ApiPropertyOptional({ enum: ReportSort, default: ReportSort.NEWEST })
  @IsOptional()
  @IsEnum(ReportSort)
  sort?: ReportSort;
}

/** Body of PATCH /admin/reports/:id (Member 1's endpoint). */
export class ResolveReportDto {
  @ApiProperty({ enum: ModerationAction, example: ModerationAction.HIDE })
  @IsEnum(ModerationAction)
  action: ModerationAction;

  @ApiPropertyOptional({ maxLength: RESOLUTION_NOTE_MAX, example: 'Confirmed spam.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, RESOLUTION_NOTE_MAX)
  note?: string;
}

// ------------------------------------------------------------------ responses

export class ReportSnapshotDto {
  @ApiProperty({ example: '507f1f77bcf86cd799439011' })
  authorId: string;

  @ApiProperty({ nullable: true, type: String, example: 'Cairo on a Budget' })
  title: string | null;

  @ApiProperty({ example: 'Day 1: the Pyramids of Giza...' })
  excerpt: string;
}

export class ReportDto {
  @ApiProperty({ example: '6737b1c2d3e4f50617283940' })
  id: string;

  @ApiProperty({ enum: ReportTargetType })
  targetType: ReportTargetType;

  @ApiProperty({ example: '6735f0c2a1b2c3d4e5f60700' })
  targetId: string;

  @ApiProperty({ enum: ReportReason })
  reason: ReportReason;

  @ApiProperty({ nullable: true, type: String, example: 'Same link posted on 20 travel posts' })
  description: string | null;

  @ApiProperty({ type: ReportSnapshotDto })
  snapshot: ReportSnapshotDto;

  @ApiProperty({ type: PublicAuthorDto })
  reporter: PublicAuthorDto;

  @ApiProperty({ enum: ReportStatus })
  status: ReportStatus;

  @ApiProperty({ enum: ModerationAction, nullable: true })
  action: ModerationAction | null;

  @ApiProperty({ enum: ReportCloseReason, nullable: true })
  closeReason: ReportCloseReason | null;

  @ApiProperty({ nullable: true, type: Date, example: null })
  resolvedAt: Date | null;

  @ApiPropertyOptional({ nullable: true, type: String, description: 'Admin view only', example: '507f1f77bcf86cd799439099' })
  resolvedBy?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, description: 'Admin view only', example: 'Confirmed spam' })
  resolutionNote?: string | null;

  @ApiProperty({ example: '2026-11-14T10:30:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-11-14T10:30:00.000Z' })
  updatedAt: Date;
}

/** Result of ModerationService hide/unhide/delete. */
export class ModerationResultDto {
  @ApiProperty({ enum: ReportTargetType })
  targetType: ReportTargetType;

  @ApiProperty()
  targetId: string;

  @ApiProperty({ enum: ['hide', 'unhide', 'delete'] })
  action: 'hide' | 'unhide' | 'delete';

  @ApiProperty({ description: 'false if the content was already in that state (e.g. hiding hidden content)' })
  changed: boolean;

  @ApiProperty({ description: 'Pending reports on this content that were closed as action_taken' })
  reportsClosed: number;
}
