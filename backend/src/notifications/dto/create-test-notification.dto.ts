import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { NotificationType } from '../schemas/notification.schema';

// TEMPORARY: only used by POST /api/notifications/test for Swagger testing
export class CreateTestNotificationDto {
  @ApiProperty({
    enum: NotificationType,
    example: NotificationType.BOOKING_CONFIRMED,
  })
  @IsEnum(NotificationType)
  type: NotificationType;

  @ApiProperty({ example: 'Booking confirmed' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title: string;

  @ApiProperty({ example: 'Your flight booking ABC123 is confirmed.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  message: string;
}
