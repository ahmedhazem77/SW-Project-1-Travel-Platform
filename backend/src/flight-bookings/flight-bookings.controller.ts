import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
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
  ChangeFlightDto,
  CreateFlightBookingDto,
  ETicketResponseDto,
  FlightBookingListQueryDto,
  FlightBookingPageDto,
  FlightBookingResponseDto,
} from './dto/flight-booking.dto';
import { CreateHoldDto, HoldResponseDto } from './dto/flight-hold.dto';
import { FlightBookingsService } from './flight-bookings.service';
import { FlightHoldsService } from './flight-holds.service';
import { SeatSelectionService } from './seat-selection.service';

@ApiTags('Flight Bookings')
@Controller('flight-bookings')
@UsePipes(flightValidation)
export class FlightBookingsController {
  constructor(
    private readonly bookings: FlightBookingsService,
    private readonly holds: FlightHoldsService,
    private readonly seats: SeatSelectionService,
  ) {}

  @Post('hold')
  @Protected('traveler')
  @ApiOperation({
    summary: 'FLT-22: Hold seats for 10 minutes (one flight, or outbound + return)',
    description:
      'Seats are reserved atomically. A round trip holds both flights or neither. ' +
      'Send the same idempotencyKey again to get the same hold back. ' +
      'A user can have at most 5 active holds; more gets 429.',
  })
  @ApiCreatedResponse({ type: HoldResponseDto })
  @ApiErrors(400, 404, 409, 429)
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
  @ApiOperation({ summary: 'FLT-25: One of my flight bookings in full' })
  @ApiOkResponse({ type: FlightBookingResponseDto })
  @ApiErrors(400, 404)
  async findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentFlightActor() actor: FlightActor) {
    return this.bookings.viewOwned(id, actor.userId);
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
      'Seats go back once. Calling it again returns the cancelled booking.',
  })
  @ApiOkResponse({ type: FlightBookingResponseDto })
  @ApiErrors(404, 409)
  async cancel(@Param('id', ParseObjectIdPipe) id: string, @CurrentFlightActor() actor: FlightActor) {
    return FlightBookingsService.toResponse(await this.bookings.cancelByUser(id, actor));
  }

  @Patch(':id/change-flight')
  @Protected('traveler')
  @ApiOperation({
    summary: 'FLT-27: Move my confirmed one-way booking to another flight (same route and cabin)',
    description:
      'Same fare: swaps. Cheaper: swaps and the difference is refunded through Payments. ' +
      'More expensive: 501, because an extra payment is not supported yet. Seats on the new flight are ' +
      'taken and the old ones released together; chosen seats are cleared. Repeating the request is harmless.',
  })
  @ApiOkResponse({ type: FlightBookingResponseDto })
  @ApiErrors(400, 404, 409, 501)
  async changeFlight(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: ChangeFlightDto,
    @CurrentFlightActor() actor: FlightActor,
  ) {
    return FlightBookingsService.toResponse(await this.bookings.changeFlight(id, dto.newFlightId, actor));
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
