import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { TestBookingGateway } from './test-booking.gateway';
import { BOOKING_TYPES } from '../gateways/booking-gateway';
import type { BookingType } from '../gateways/booking-gateway';
import { CurrentUserId } from '../../notifications/utils/current-user.decorator';

class CreateTestBookingDto {
  @ApiProperty({ enum: BOOKING_TYPES, example: 'flight' })
  @IsIn(BOOKING_TYPES)
  bookingType: BookingType;

  @ApiProperty({ example: 250.5, description: 'Price in USD' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(10000)
  amount: number;

  @ApiPropertyOptional({
    example: 10,
    description: 'Hold length in minutes (1 = test expiry fast)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  holdMinutes?: number;
}

class CancelTestBookingDto {
  @ApiProperty({
    example: 50,
    description: 'Refund % (Members 2/3 compute this from tiers)',
  })
  @IsInt()
  @Min(0)
  @Max(100)
  refundPercent: number;
}

// ⚠️ TEMPORARY - DELETE BEFORE THE PULL REQUEST ⚠️
@ApiTags('TEMP - Test bookings (delete before PR)')
@ApiHeader({
  name: 'x-user-id',
  required: false,
  description: 'A user _id to act as',
})
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
@Controller('test-bookings')
export class TestBookingsController {
  constructor(private readonly gateway: TestBookingGateway) {}

  @Post()
  @ApiOperation({
    summary: 'TEMP: create a fake pending booking to test payments',
  })
  create(@CurrentUserId() userId: string, @Body() dto: CreateTestBookingDto) {
    return this.gateway.create(
      userId,
      dto.bookingType,
      dto.amount,
      dto.holdMinutes,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'TEMP: see the fake booking status' })
  findOne(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.gateway.findOwned(id, userId);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: 'TEMP: cancel a confirmed fake booking -> triggers a refund',
  })
  cancel(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Body() dto: CancelTestBookingDto,
  ) {
    return this.gateway.cancel(id, userId, dto.refundPercent);
  }

  @Post(':id/expire')
  @HttpCode(200)
  @ApiOperation({
    summary: 'TEMP: end the 10-minute hold now -> payment is cancelled',
  })
  expire(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.gateway.expireNow(id, userId);
  }
}
