import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import { ListNotificationsQueryDto } from './dto/list-notifications.query.dto';
import { CreateTestNotificationDto } from './dto/create-test-notification.dto';
import { CurrentUserId } from './utils/current-user.decorator';

@ApiTags('Notifications')
@ApiHeader({
  name: 'x-user-id',
  required: false,
  description: 'TEMPORARY: a user _id to act as, until Member 1 login is ready',
})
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
  countUnread(@CurrentUserId() userId: string) {
    return this.notificationsService.countUnread(userId);
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all my notifications as read (GEN-01)' })
  markAllAsRead(@CurrentUserId() userId: string) {
    return this.notificationsService.markAllAsRead(userId);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark one of my notifications as read (GEN-01)' })
  @ApiParam({ name: 'id', description: 'Notification _id' })
  @ApiResponse({ status: 404, description: 'Not found or not yours' })
  markAsRead(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.notificationsService.markAsRead(userId, id);
  }

  // TEMPORARY test endpoint - remove before the final PR
  @Post('test')
  @ApiOperation({
    summary: 'TEMP: create a notification for myself (testing only)',
  })
  createTest(
    @CurrentUserId() userId: string,
    @Body() dto: CreateTestNotificationDto,
  ) {
    return this.notificationsService.create({ userId, ...dto });
  }
}
