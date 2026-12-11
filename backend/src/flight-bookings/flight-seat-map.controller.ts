import { Controller, Get, Param, Query, UsePipes } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrors, flightValidation, ParseObjectIdPipe } from '../flights/flight-http';
import { SeatMapQueryDto, SeatMapResponseDto } from './dto/flight-seat.dto';
import { FlightSeatsService } from './flight-seats.service';

@ApiTags('Flights')
@Controller('flights')
@UsePipes(flightValidation)
export class FlightSeatMapController {
  constructor(private readonly seats: FlightSeatsService) {}

  @Get(':id/seat-map')
  @ApiOperation({
    summary: 'FLT-28: Seat map of one cabin, with each seat free or taken',
    description: 'Public, like flight search. Seats are listed row by row; columns gives the letters left to right.',
  })
  @ApiOkResponse({ type: SeatMapResponseDto })
  @ApiErrors(400, 404)
  seatMap(@Param('id', ParseObjectIdPipe) id: string, @Query() q: SeatMapQueryDto) {
    return this.seats.seatMap(id, q.cabinClass);
  }
}
