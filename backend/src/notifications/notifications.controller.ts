import {
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import {
  NotificationDto,
  NotificationListDto,
  UnreadCountDto,
  UpdatedCountDto,
} from './dto/notification-response.dto';
import { ListNotificationsQueryDto } from './dto/list-notifications.query.dto';
import { CurrentUserId } from './utils/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ACCESS_COOKIE } from '../auth/cookie.util';

@ApiTags('Notifications')
// Member 1's login: only the logged-in user's own notifications
@ApiCookieAuth(ACCESS_COOKIE)
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ description: 'Not logged in' })
// Validation only for this controller (we don't touch main.ts)
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List my notifications, newest first (GEN-01)' })
  @ApiOkResponse({ type: NotificationListDto })
  findMine(
    @CurrentUserId() userId: string,
    @Query() query: ListNotificationsQueryDto,
  ) {
    return this.notificationsService.findMine(
      userId,
      query.page,
      query.unreadOnly,
    );
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Count my unread notifications (GEN-01)' })
  @ApiOkResponse({ type: UnreadCountDto })
  countUnread(@CurrentUserId() userId: string) {
    return this.notificationsService.countUnread(userId);
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all my notifications as read (GEN-01)' })
  @ApiOkResponse({ type: UpdatedCountDto })
  markAllAsRead(@CurrentUserId() userId: string) {
    return this.notificationsService.markAllAsRead(userId);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark one of my notifications as read (GEN-01)' })
  @ApiParam({ name: 'id', description: 'Notification _id' })
  @ApiOkResponse({ type: NotificationDto })
  @ApiResponse({ status: 400, description: 'Invalid notification id' })
  @ApiResponse({ status: 404, description: 'Not found or not yours' })
  markAsRead(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.notificationsService.markAsRead(userId, id);
  }
}
