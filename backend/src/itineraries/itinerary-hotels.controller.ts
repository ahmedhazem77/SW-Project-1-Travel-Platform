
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
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Types } from 'mongoose';
import type { Request } from 'express';

import { HotelSearchService } from '../hotels/hotel-search.service';
import { SearchPageDto } from '../hotels/dto/hotel-response.dto';
import { hotelValidation } from '../hotels/hotel-api';

import { ItinerariesService } from './itineraries.service';
import { ItineraryHotelSearchDto } from './dto/itinerary-hotel-search.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ApiItineraryOperation } from './itinerary-swagger.decorator';

type AuthenticatedRequest = Request & {
  user?: {
    userId: string;
  };
};

@ApiTags('Itineraries')
@Controller('itineraries')
@UseGuards(JwtAuthGuard)
@UsePipes(hotelValidation)
export class ItineraryHotelsController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
    private readonly hotelSearchService: HotelSearchService,
  ) {}

  @Get(':id/hotels')
  @ApiItineraryOperation({
    requirement: 'ITN-25',
    summary: 'Search hotels for an itinerary city group',
    description:
      'Verifies ownership, derives consecutive city-group dates, and reuses hotel search. Page size defaults to 10.',
    response: SearchPageDto,
    params: ['id'],
    serviceUnavailable: true,
  })
  @ApiQuery({ name: 'dayId', required: false, type: String })
  @ApiQuery({ name: 'cityId', required: false, type: String })
  @ApiQuery({ name: 'guests', required: true, type: Number })
  @ApiQuery({ name: 'roomCount', required: false, type: Number })
  @ApiQuery({ name: 'countryId', required: false, type: String })
  @ApiQuery({ name: 'currency', required: false, type: String })
  @ApiQuery({ name: 'minPrice', required: false, type: Number })
  @ApiQuery({ name: 'maxPrice', required: false, type: Number })
  @ApiQuery({ name: 'minRating', required: false, type: Number })
  @ApiQuery({ name: 'sort', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 10 })
  async searchHotels(
    @Param('id') itineraryId: string,
    @Query() query: ItineraryHotelSearchDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const userId = request.user?.userId;

    if (!userId) {
      throw new UnauthorizedException('Authentication required');
    }

    const itineraryContext =
      await this.itinerariesService.getHotelSearchContext(
        itineraryId,
        userId,
        query.dayId,
        query.cityId,
      );

    const searchOptions = { ...query };
    delete searchOptions.dayId;
    delete searchOptions.cityId;
    delete searchOptions.checkIn;
    delete searchOptions.checkOut;
    return this.hotelSearchService.search({
      ...searchOptions,
      cityId: new Types.ObjectId(itineraryContext.cityId),
      countryId: query.countryId
        ? new Types.ObjectId(query.countryId)
        : undefined,
      checkIn: itineraryContext.checkIn,
      checkOut: itineraryContext.checkOut,
      roomCount: query.roomCount ?? 1,
      page: query.page ?? 1,
      limit: query.limit ?? 10,
      sort: query.sort ?? 'id',
    });
  }
}
