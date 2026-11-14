import { Body, Controller, Get, Post, Query, UsePipes } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Auth, CurrentUser, Role } from '../common/auth-placeholders';
import type { AuthUser } from '../common/auth-placeholders';
import { ApiPaginatedResponse, Paginated } from '../common/pagination';
import { AppValidationPipe } from '../common/validation.pipe';
import { CreateReportDto, MyReportsQueryDto, ReportDto } from './dto/report.dto';
import { ReportsService } from './reports.service';

/** Users and provider moderators can report; admins act directly (via Member 1's admin endpoints). */
const REPORTER_ROLES = [Role.USER, Role.AIRLINE_MODERATOR, Role.HOTEL_MODERATOR];

@ApiTags('Reports')
@Controller('reports')
@UsePipes(AppValidationPipe)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  @Auth(...REPORTER_ROLES)
  @ApiOperation({
    summary: 'GEN-09: Report a post, comment or hotel review',
    description:
      'One pending report per user per item. Reviews become reportable in Phase 5. ' +
      'Description is required when reason is "other".',
  })
  @ApiCreatedResponse({ type: ReportDto })
  @ApiBadRequestResponse({ description: 'Invalid input, or reporting reviews (not supported yet)' })
  @ApiForbiddenResponse({ description: 'Reporting your own content, or role not allowed' })
  @ApiNotFoundResponse({ description: 'Content not found or not publicly visible' })
  @ApiConflictResponse({ description: 'You already have a pending report on this content' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReportDto): Promise<ReportDto> {
    return this.reports.create(user, dto);
  }

  @Get('mine')
  @Auth(...REPORTER_ROLES)
  @ApiOperation({ summary: "GEN-09: List the caller's own reports and their status" })
  @ApiPaginatedResponse(ReportDto)
  listMine(
    @CurrentUser() user: AuthUser,
    @Query() query: MyReportsQueryDto,
  ): Promise<Paginated<ReportDto>> {
    return this.reports.listMine(user, query);
  }
}
