import { Controller, Get, Param, Query, Res, UsePipes } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentFlightActor, Protected } from '../flights/flight-access.guard';
import type { FlightActor } from '../flights/flight-dependencies';
import { ApiErrors, flightValidation, ParseObjectIdPipe } from '../flights/flight-http';
import { ModeratorBookingListQueryDto, ModeratorBookingsResponseDto } from './dto/flight-booking.dto';
import { FlightBookingsService } from './flight-bookings.service';

// Booking views of one flight for its airline moderator (FLT-29). They read
// bookings, so they live in this module but sit under /flights.
@ApiTags('Flights')
@Controller('flights')
@UsePipes(flightValidation)
export class FlightManifestController {
  constructor(private readonly bookings: FlightBookingsService) {}

  @Get(':id/bookings')
  @Protected('airline_moderator')
  @ApiOperation({ summary: 'FLT-29: Confirmed, completed and cancelled bookings of a flight, with seats left per cabin' })
  @ApiOkResponse({ type: ModeratorBookingsResponseDto })
  @ApiErrors(400, 401, 403, 404)
  list(
    @Param('id', ParseObjectIdPipe) id: string,
    @Query() query: ModeratorBookingListQueryDto,
    @CurrentFlightActor() actor: FlightActor,
  ) {
    return this.bookings.listForFlight(id, actor, query);
  }

  @Get(':id/passengers/export')
  @Protected('airline_moderator')
  @ApiOperation({ summary: 'FLT-29: Download the passenger list of a flight as CSV' })
  @ApiProduces('text/csv')
  @ApiOkResponse({
    description:
      'CSV file (attachment) with one row per passenger of the confirmed and completed bookings on the flight',
    content: {
      'text/csv': {
        schema: {
          type: 'string',
          example: 'bookingReference,fullName,passengerType,documentNumber,cabin,extraBags\r\n',
        },
      },
    },
  })
  @ApiErrors(400, 401, 403, 404)
  async export(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentFlightActor() actor: FlightActor,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const { filename, csv } = await this.bookings.passengerCsv(id, actor);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return csv;
  }
}
