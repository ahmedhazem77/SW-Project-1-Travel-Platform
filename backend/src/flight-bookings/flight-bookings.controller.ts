import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UsePipes,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentFlightActor, Protected } from '../flights/flight-access.guard';
import type { FlightActor } from '../flights/flight-dependencies';
import { ApiErrors, flightValidation, ParseObjectIdPipe } from '../flights/flight-http';
import {
  CancellationQuoteDto,
  CreateFlightBookingDto,
  ETicketResponseDto,
  FlightBookingListQueryDto,
  FlightBookingDetailDto,
  FlightBookingPageDto,
  FlightBookingResponseDto,
} from './dto/flight-booking.dto';
import { CreateHoldDto, HoldResponseDto } from './dto/flight-hold.dto';
import { RefundReadService } from '../refunds/refund-read.service';
import { FlightBookingsService } from './flight-bookings.service';
import { FlightHoldsService } from './flight-holds.service';

@ApiTags('Flight Bookings')
@Controller('flight-bookings')
@UsePipes(flightValidation)
export class FlightBookingsController {
  constructor(
    private readonly bookings: FlightBookingsService,
    private readonly holds: FlightHoldsService,
    private readonly refunds: RefundReadService,
  ) {}

  @Post('hold')
  @Protected('traveler')
  @ApiOperation({
    summary: 'FLT-22: Hold seats for 10 minutes (one flight, or outbound + return)',
    description:
      'Seats are reserved atomically. A round trip holds both flights or neither. ' +
      'Send the same idempotencyKey again to get the same hold back.',
  })
  @ApiCreatedResponse({ type: HoldResponseDto })
  @ApiErrors(400, 404, 409)
  async hold(@Body() dto: CreateHoldDto, @CurrentFlightActor() actor: FlightActor) {
    return FlightHoldsService.toResponse(await this.holds.createHold(dto, actor));
  }

  @Post()
  @Protected('traveler')
  @ApiOperation({
    summary: 'FLT-19, FLT-21: Create a pending_payment booking from a hold (passengers and extra baggage)',
    description:
      'Fixes the price and the airline policy versions. Pay before paymentDeadline or the booking expires.',
  })
  @ApiCreatedResponse({ type: FlightBookingResponseDto })
  @ApiErrors(400, 404, 409)
  async create(@Body() dto: CreateFlightBookingDto, @CurrentFlightActor() actor: FlightActor) {
    return FlightBookingsService.toResponse(await this.bookings.createBooking(dto, actor));
  }

  @Get()
  @Protected('traveler')
  @ApiOperation({ summary: 'FLT-25: My flight bookings, optionally grouped as upcoming, past or cancelled' })
  @ApiOkResponse({ type: FlightBookingPageDto })
  @ApiErrors(400)
  list(@Query() query: FlightBookingListQueryDto, @CurrentFlightActor() actor: FlightActor) {
    return this.bookings.listOwn(actor, query);
  }

  @Get(':id')
  @Protected('traveler')
  @ApiOperation({ summary: 'FLT-25, PAY-03: One of my flight bookings with recorded refund statuses' })
  @ApiOkResponse({ type: FlightBookingDetailDto })
  @ApiErrors(400, 404)
  async findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentFlightActor() actor: FlightActor) {
    const booking = await this.bookings.findOwned(id, actor.userId);
    return {
      ...FlightBookingsService.toResponse(booking),
      refunds: await this.refunds.listForBooking('flight', id, String(actor.userId)),
    };
  }

  @Get(':id/cancellation-quote')
  @Protected('traveler')
  @ApiOperation({ summary: 'FLT-26: Refund the user would get if they cancel now' })
  @ApiOkResponse({ type: CancellationQuoteDto })
  @ApiErrors(404, 409)
  quote(@Param('id', ParseObjectIdPipe) id: string, @CurrentFlightActor() actor: FlightActor) {
    return this.bookings.quoteCancellation(id, actor);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Protected('traveler')
  @ApiOperation({
    summary: 'FLT-26: Cancel my booking before departure',
    description:
      'Refund follows the cancellation tiers accepted at booking (the outbound flight for round trips). ' +
      'Only confirmed bookings can be cancelled. Unpaid bookings expire at the payment deadline. Seats go back once. Calling it again returns the cancelled booking.',
  })
  @ApiOkResponse({ type: FlightBookingResponseDto })
  @ApiErrors(404, 409)
  async cancel(@Param('id', ParseObjectIdPipe) id: string, @CurrentFlightActor() actor: FlightActor) {
    return FlightBookingsService.toResponse(await this.bookings.cancelByUser(id, actor));
  }

  @Get(':id/e-ticket')
  @Protected('traveler')
  @ApiOperation({
    summary: 'FLT-23: E-ticket data for a confirmed booking',
    description: 'Returns the data only. The PDF is produced by the exports service (Member 6).',
  })
  @ApiOkResponse({ type: ETicketResponseDto })
  @ApiErrors(404, 409)
  eTicket(@Param('id', ParseObjectIdPipe) id: string, @CurrentFlightActor() actor: FlightActor) {
    return this.bookings.getETicket(id, actor);
  }
}
