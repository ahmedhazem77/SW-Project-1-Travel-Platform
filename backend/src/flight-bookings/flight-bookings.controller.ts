import {
  Body,
  Controller,
  Get,
  HttpCode,
  Delete,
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
  CreateFlightBookingDto,
  ETicketResponseDto,
  FlightBookingListQueryDto,
  FlightBookingDetailDto,
  FlightBookingPageDto,
  FlightBookingResponseDto,
} from './dto/flight-booking.dto';
import { CreateHoldDto, HoldResponseDto } from './dto/flight-hold.dto';
import { ChooseSeatDto } from './dto/flight-seat.dto';
import {
  ChangeFlightDto,
  ChangeOptionsQueryDto,
  ChangeOptionsResponseDto,
  FlightChangeResponseDto,
} from './dto/flight-change.dto';
import { ChangeResultDto } from './dto/flight-change-result.dto';
import { FlightChangesService } from './flight-changes.service';
import { FlightSeatsService } from './flight-seats.service';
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
    private readonly seats: FlightSeatsService,
    private readonly changes: FlightChangesService,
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

  @Get('changes/:changeId')
  @Protected('traveler')
  @ApiOperation({ summary: 'FLT-27: One of my flight changes, e.g. to open its payment page' })
  @ApiOkResponse({ type: FlightChangeResponseDto })
  @ApiErrors(400, 404)
  async findChange(@Param('changeId', ParseObjectIdPipe) changeId: string, @CurrentFlightActor() actor: FlightActor) {
    return FlightChangesService.toResponse(await this.changes.findOne(changeId, actor.userId));
  }

  @Get(':id')
  @Protected('traveler')
  @ApiOperation({ summary: 'FLT-25, PAY-03: One of my flight bookings with recorded refund statuses' })
  @ApiOkResponse({ type: FlightBookingDetailDto })
  @ApiErrors(400, 404)
  async findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentFlightActor() actor: FlightActor) {
    const booking = await this.bookings.findOwned(id, actor.userId);
    const pending = await this.changes.pendingFor(id, actor);
    const changeIds = [id, ...booking.changes.map((c) => String(c.changeId)), ...(pending ? [String(pending._id)] : [])];
    return {
      ...FlightBookingsService.toResponse(booking),
      refunds: await this.refunds.listForBooking('flight', changeIds, String(actor.userId)),
      pendingChange: pending ? FlightChangesService.toResponse(pending) : undefined,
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

  @Patch(':id/seat')
  @Protected('traveler')
  @ApiOperation({
    summary: 'FLT-28: Choose, move or give back a passenger seat',
    description:
      'For pending or confirmed bookings before departure. A seat belongs to one passenger on one flight; ' +
      'taking a seat that is already taken answers 409. Send seat null to give the seat back.',
  })
  @ApiOkResponse({ type: FlightBookingResponseDto })
  @ApiErrors(400, 404, 409)
  async chooseSeat(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: ChooseSeatDto, @CurrentFlightActor() actor: FlightActor) {
    const booking = await this.bookings.findOwned(id, actor.userId);
    return FlightBookingsService.toResponse(await this.seats.setSeat(booking, dto));
  }

  @Get(':id/change-options')
  @Protected('traveler')
  @ApiOperation({
    summary: 'FLT-27: Flights of the same route and cabin on a date, with the price difference of moving to each',
  })
  @ApiOkResponse({ type: ChangeOptionsResponseDto })
  @ApiErrors(400, 404, 409)
  changeOptions(@Param('id', ParseObjectIdPipe) id: string, @Query() query: ChangeOptionsQueryDto, @CurrentFlightActor() actor: FlightActor) {
    return this.changes.options(id, actor, query);
  }

  @Patch(':id/change-flight')
  @Protected('traveler')
  @ApiOperation({
    summary: 'FLT-27: Move a confirmed booking to another flight of the same route and cabin',
    description:
      'The new seats are held first. A cheaper or equal flight is applied at once and the difference is refunded. ' +
      'A dearer flight comes back with applied=false and paymentRequired: accept the policies and pay the difference ' +
      'with POST /payments using bookingType "flight" and the change id as bookingId within 10 minutes.',
  })
  @ApiOkResponse({ type: ChangeResultDto })
  @ApiErrors(400, 404, 409)
  async changeFlight(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: ChangeFlightDto, @CurrentFlightActor() actor: FlightActor): Promise<ChangeResultDto> {
    const { change, booking, quote } = await this.changes.change(id, actor, dto);
    return {
      applied: change.status === 'applied',
      change: FlightChangesService.toResponse(change, quote),
      booking: FlightBookingsService.toResponse(booking),
    };
  }

  @Delete(':id/change-flight')
  @Protected('traveler')
  @ApiOperation({ summary: 'FLT-27: Give up a flight change that is waiting for payment; the held seats go back' })
  @ApiOkResponse({ type: FlightBookingResponseDto })
  @ApiErrors(404)
  async abandonChange(@Param('id', ParseObjectIdPipe) id: string, @CurrentFlightActor() actor: FlightActor) {
    return FlightBookingsService.toResponse(await this.changes.abandon(id, actor));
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
