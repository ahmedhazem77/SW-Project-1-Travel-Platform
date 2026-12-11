import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RefundReadService } from '../refunds/refund-read.service';
import { HotelBookingsService } from './hotel-bookings.service';
import { BookingCancellationService } from './booking-cancellation.service';
import {
  CreateBookingDto,
  CancelBookingDto,
  OwnerBookingListDto,
} from './dto/booking.dto';
import {
  BookingResponseDto,
  BookingDetailDto,
  GroupedBookingsDto,
  QuoteResponseDto,
} from '../hotels/dto/hotel-response.dto';
import {
  CurrentHotelActor,
  HotelAccessGuard,
} from '../hotels/hotel-access.guard';
import type { Actor } from '../hotels/hotel-dependencies';
import {
  HotelApiErrors,
  hotelValidation,
  objectId,
  hotelIdentityDescription,
} from '../hotels/hotel-api';
@ApiTags('Hotel reservations')
@HotelApiErrors()
@UsePipes(hotelValidation)
@UseGuards(HotelAccessGuard)
@Controller('hotel-bookings')
export class HotelBookingsController {
  constructor(
    private readonly bookings: HotelBookingsService,
    private readonly cancellation: BookingCancellationService,
    private readonly refunds: RefundReadService,
  ) {}
  @Post()
  @ApiOperation({
    summary: 'HTL-16, HTL-18: Create a 10-minute atomic room hold',
    description: hotelIdentityDescription,
  })
  @ApiCreatedResponse({ type: BookingResponseDto })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    schema: { type: 'string', minLength: 1, maxLength: 128 },
  })
  create(
    @CurrentHotelActor() actor: Actor,
    @Body() input: CreateBookingDto,
    @Headers('idempotency-key') key: string,
  ) {
    return this.bookings.create(actor, input, key);
  }
  @Get()
  @ApiOperation({
    summary: 'HTL-20: Owned Upcoming/Past/Cancelled reservations',
    description: hotelIdentityDescription,
  })
  @ApiOkResponse({ type: GroupedBookingsDto })
  list(@CurrentHotelActor() actor: Actor, @Query() q: OwnerBookingListDto) {
    return this.bookings.listOwner(actor, q);
  }
  @Get(':id/cancellation-quote')
  @ApiOperation({
    summary: 'HTL-21: Preview the purchased-policy refund',
    description: hotelIdentityDescription,
  })
  @ApiOkResponse({ type: QuoteResponseDto })
  quote(@CurrentHotelActor() actor: Actor, @Param('id') id: string) {
    return this.cancellation.quote(actor, objectId(id));
  }
  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: 'HTL-21: Confirm whole-reservation cancellation',
    description: hotelIdentityDescription,
  })
  @ApiOkResponse({ type: BookingResponseDto })
  cancel(
    @CurrentHotelActor() actor: Actor,
    @Param('id') id: string,
    @Body() input: CancelBookingDto,
  ) {
    return this.cancellation.cancel(actor, objectId(id), input);
  }
  @Get(':id')
  @ApiOperation({
    summary: 'HTL-20, PAY-03: Read an authorized reservation with recorded refund statuses',
    description: hotelIdentityDescription,
  })
  @ApiOkResponse({ type: BookingDetailDto })
  async get(@CurrentHotelActor() actor: Actor, @Param('id') id: string) {
    const booking = await this.bookings.get(actor, objectId(id));
    return {
      ...booking,
      refunds: await this.refunds.listForBooking('hotel', id, booking.ownerId),
    };
  }
}
