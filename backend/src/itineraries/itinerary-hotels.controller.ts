
import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Types } from 'mongoose';
import type { Request } from 'express';

import { HotelSearchService } from '../hotels/hotel-search.service';
import { HotelSearchDto } from '../hotels/dto/hotel-search.dto';
import { SearchPageDto } from '../hotels/dto/hotel-response.dto';
import { hotelValidation } from '../hotels/hotel-api';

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
@UsePipes(hotelValidation)
export class ItineraryHotelsController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
    private readonly hotelSearchService: HotelSearchService,
  ) {}

  @Get(':id/hotels')
  @ApiOperation({
    summary: 'Search hotels for an itinerary',
    description:
      'Verifies itinerary ownership and reuses the Hotels module search service.',
  })
  @ApiOkResponse({ type: SearchPageDto })
  async searchHotels(
    @Param('id') itineraryId: string,
    @Query() query: HotelSearchDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const userId = request.user?.userId;

    if (!userId) {
      throw new UnauthorizedException('Authentication required');
    }

    // Check that the user owns the itinerary.
    await this.itinerariesService.findOne(
      itineraryId,
      userId,
    );

  
    return this.hotelSearchService.search({
      ...query,
      cityId: query.cityId
        ? new Types.ObjectId(query.cityId)
        : undefined,
      countryId: query.countryId
        ? new Types.ObjectId(query.countryId)
        : undefined,
    });
  }
}
