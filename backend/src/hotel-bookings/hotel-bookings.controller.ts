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
  ApiCookieAuth,
} from '@nestjs/swagger';
import { ACCESS_COOKIE } from '../auth/cookie.util';
import { ownerView } from './booking-view';
import { HotelBookingsService } from './hotel-bookings.service';
import { BookingCancellationService } from './booking-cancellation.service';
import {
  CreateBookingDto,
  CancelBookingDto,
  OwnerBookingListDto,
} from './dto/booking.dto';
import {
  BookingResponseDto,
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
@ApiCookieAuth(ACCESS_COOKIE)
@Controller('hotel-bookings')
export class HotelBookingsController {
  constructor(
    private readonly bookings: HotelBookingsService,
    private readonly cancellation: BookingCancellationService,
  ) {}
  @Post()
  @ApiOperation({
    summary: 'HTL-16, HTL-18: Create a 10-minute atomic room hold',
    description: hotelIdentityDescription,
  })
  @ApiCreatedResponse({ type: BookingResponseDto })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description:
      'Send the same key to retry safely and get the same hold back. If it is missing, the server ' +
      'generates one, so a retry without the header creates a new hold.',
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
  @Post(':id/cancellation-quote')
  @HttpCode(200)
  @ApiOperation({
    summary: 'HTL-21: Preview the purchased-policy refund',
    description:
      'POST because the quote is saved: the following cancel must use the quote it returns. ' +
      hotelIdentityDescription,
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
  async cancel(
    @CurrentHotelActor() actor: Actor,
    @Param('id') id: string,
    @Body() input: CancelBookingDto,
  ) {
    return ownerView(await this.cancellation.cancel(actor, objectId(id), input));
  }
  @Get(':id')
  @ApiOperation({
    summary: 'HTL-20: Read an authorized reservation',
    description: hotelIdentityDescription,
  })
  @ApiOkResponse({ type: BookingResponseDto })
  get(@CurrentHotelActor() actor: Actor, @Param('id') id: string) {
    return this.bookings.get(actor, objectId(id));
  }
}
