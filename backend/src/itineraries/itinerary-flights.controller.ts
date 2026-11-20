
import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  BadRequestException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { FlightSearchService } from '../flights/flight-search.service';
import {
  FlightSearchQueryDto,
  FlightSearchResponseDto,
  TripType,
} from '../flights/dto/flight-search.dto';

import { ItinerariesService } from './itineraries.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ItineraryFlightSearchDto } from './dto/itinerary-flight-search.dto';
import { ApiItineraryOperation } from './itinerary-swagger.decorator';

type AuthenticatedRequest = Request & {
  user?: {
    userId: string;
  };
};

@ApiTags('Itineraries')
@Controller('itineraries')
@UseGuards(JwtAuthGuard)
export class ItineraryFlightsController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
    private readonly flightSearchService: FlightSearchService,
  ) {}

  @Get(':id/flights')
  @ApiItineraryOperation({
    requirement: 'ITN-26',
    summary: 'Search flights from an itinerary',
    description:
      'Checks itinerary ownership, derives dates and a destination airport from the first itinerary-day city, validates an optional destination override against that city, and reuses the Flights module search service.',
    response: FlightSearchResponseDto,
    params: ['id'],
    serviceUnavailable: true,
  })
  @ApiQuery({ name: 'origin', required: true, type: String })
  @ApiQuery({ name: 'destination', required: false, type: String })
  @ApiQuery({ name: 'tripType', required: false, enum: TripType })
  @ApiQuery({ name: 'departureDate', required: false, type: String })
  @ApiQuery({ name: 'returnDate', required: false, type: String })
  @ApiQuery({ name: 'adults', required: false, type: Number })
  @ApiQuery({ name: 'children', required: false, type: Number })
  @ApiQuery({ name: 'infants', required: false, type: Number })
  @ApiQuery({ name: 'cabinClass', required: false, type: String })
  @ApiQuery({ name: 'minPrice', required: false, type: Number })
  @ApiQuery({ name: 'maxPrice', required: false, type: Number })
  @ApiQuery({ name: 'sortBy', required: false, type: String })
  @ApiQuery({ name: 'sortOrder', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async searchFlights(
    @Param('id') itineraryId: string,
    @Query() query: ItineraryFlightSearchDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<FlightSearchResponseDto> {
    const userId = request.user?.userId;

    if (!userId) {
      throw new UnauthorizedException('Authentication required');
    }
    if (!query.origin) {
      throw new BadRequestException(
        'An origin airport is required',
      );
    }

    const itineraryContext =
      await this.itinerariesService.getFlightSearchContext(
        itineraryId,
        userId,
        query.destination,
      );
    const destination =
      query.destination ?? itineraryContext.destinationAirport;
    if (!destination) {
      throw new BadRequestException(
        `No destination airport is available for itinerary city (${itineraryContext.destinationCityId})`,
      );
    }

    const tripType = query.tripType ?? TripType.ONE_WAY;
    const searchQuery = Object.assign(
      new FlightSearchQueryDto(),
      query,
      {
        destination,
        departureDate:
          query.departureDate ??
          itineraryContext.departureDate,
        returnDate:
          tripType === TripType.ROUND_TRIP
            ? query.returnDate ?? itineraryContext.returnDate
            : query.returnDate,
        tripType,
      },
    );
    return this.flightSearchService.search(searchQuery);
  }
}
