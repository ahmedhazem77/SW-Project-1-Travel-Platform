
import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { FlightSearchService } from '../flights/flight-search.service';
import {
  FlightSearchQueryDto,
  FlightSearchResponseDto,
} from '../flights/dto/flight-search.dto';

import { ItinerariesService } from './itineraries.service';
import { ItinerariesLocalTestGuard } from './guards/itineraries-local-test.guard';

type AuthenticatedRequest = Request & {
  user?: {
    userId: string;
  };
};

@ApiTags('Itineraries')
@Controller('itineraries')
@UseGuards(ItinerariesLocalTestGuard)
export class ItineraryFlightsController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
    private readonly flightSearchService: FlightSearchService,
  ) {}

  @Get(':id/flights')
  @ApiOperation({
    summary: 'ITN-26: Search flights from an itinerary',
    description:
      'Checks itinerary ownership and reuses the Flights module search service.',
  })
  @ApiOkResponse({ type: FlightSearchResponseDto })
  async searchFlights(
    @Param('id') itineraryId: string,
    @Query() query: FlightSearchQueryDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<FlightSearchResponseDto> {
    const userId = request.user?.userId;

    if (!userId) {
      throw new UnauthorizedException('Authentication required');
    }

    // Verify that the itinerary belongs to this user.
    await this.itinerariesService.findOne(itineraryId, userId);

    // Reuse Member 2's flight-search implementation.
    return this.flightSearchService.search(query);
  }
}
