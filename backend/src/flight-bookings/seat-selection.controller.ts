import { Body, Controller, Get, Param, Patch, Query, UsePipes } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentFlightActor, Protected } from '../flights/flight-access.guard';
import type { FlightActor } from '../flights/flight-dependencies';
import { ApiErrors, flightValidation, ParseObjectIdPipe } from '../flights/flight-http';
import { BookingSeatsResponseDto, ChooseSeatDto, SeatMapQueryDto, SeatMapResponseDto } from './dto/seat.dto';
import { SeatSelectionService } from './seat-selection.service';

// Lives with the bookings because the seats belong to bookings. Routes sit
// under /flights and /flight-bookings so the flights module needs no import back.
@ApiTags('Flight Bookings')
@Controller()
@UsePipes(flightValidation)
export class SeatSelectionController {
  constructor(private readonly seats: SeatSelectionService) {}

  @Get('flights/:id/seats')
  @ApiOperation({
    summary: 'FLT-28: Seat map of one cabin with taken seats',
    description: 'Rows of A-F derived from the cabin capacity.',
  })
  @ApiOkResponse({ type: SeatMapResponseDto })
  @ApiErrors(400, 404)
  seatMap(@Param('id', ParseObjectIdPipe) id: string, @Query() query: SeatMapQueryDto) {
    return this.seats.seatMap(id, query.cabin);
  }

  @Patch('flight-bookings/:id/seat')
  @Protected('traveler')
  @ApiOperation({
    summary: 'FLT-28: Choose or change a passenger seat on my held or confirmed booking',
    description: 'A seat is unique per flight and cabin. Choosing again moves the passenger and frees the old seat.',
  })
  @ApiOkResponse({ type: BookingSeatsResponseDto })
  @ApiErrors(400, 401, 403, 404, 409)
  choose(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: ChooseSeatDto,
    @CurrentFlightActor() actor: FlightActor,
  ) {
    return this.seats.choose(id, dto, actor);
  }

  @Get('flight-bookings/:id/seat')
  @Protected('traveler')
  @ApiOperation({ summary: 'FLT-28: Seats chosen on my booking' })
  @ApiOkResponse({ type: BookingSeatsResponseDto })
  @ApiErrors(400, 401, 403, 404)
  mine(@Param('id', ParseObjectIdPipe) id: string, @CurrentFlightActor() actor: FlightActor) {
    return this.seats.forOwner(id, actor);
  }
}
