import { ApiProperty } from '@nestjs/swagger';
import { NotificationType } from '../schemas/notification.schema';

// Response shapes (Swagger only)
export class NotificationDto {
  @ApiProperty() _id: string;
  @ApiProperty() userId: string;
  @ApiProperty({ enum: NotificationType }) type: NotificationType;
  @ApiProperty() title: string;
  @ApiProperty() message: string;
  @ApiProperty({ type: 'object', additionalProperties: true })
  data: Record<string, unknown>;
  @ApiProperty() isRead: boolean;
  @ApiProperty({ nullable: true, type: Date }) readAt: Date | null;
  @ApiProperty() createdAt: Date;
}

export class NotificationListDto {
  @ApiProperty({ type: [NotificationDto] }) items: NotificationDto[];
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
  @ApiProperty() total: number;
  @ApiProperty() totalPages: number;
}

export class UnreadCountDto {
  @ApiProperty() unreadCount: number;
}

export class UpdatedCountDto {
  @ApiProperty() updated: number;
}
