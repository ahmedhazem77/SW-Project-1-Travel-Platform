import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiCookieAuth,
} from '@nestjs/swagger';
import { ACCESS_COOKIE } from '../auth/cookie.util';
import { HotelsService } from './hotels.service';
import { HotelSearchService } from './hotel-search.service';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import {
  CreateHotelDto,
  UpdateHotelDto,
  HotelPoliciesDto,
} from './dto/hotel.dto';
import { HotelSearchDto, HotelDetailsDto } from './dto/hotel-search.dto';
import { HotelReservationListDto } from '../hotel-bookings/dto/booking.dto';
import {
  HotelResponseDto,
  SearchPageDto,
  HotelReservationsDto,
} from './dto/hotel-response.dto';
import {
  HotelApiErrors,
  hotelValidation,
  objectId,
  hotelIdentityDescription,
} from './hotel-api';
import {
  CurrentHotelActor,
  HotelAccessGuard,
  OptionalHotelAccessGuard,
} from './hotel-access.guard';
import type { Actor } from './hotel-dependencies';
@ApiTags('Hotels')
@HotelApiErrors()
@UsePipes(hotelValidation)
@Controller('hotels')
export class HotelsController {
  constructor(
    private readonly hotels: HotelsService,
    private readonly searchService: HotelSearchService,
    private readonly bookings: HotelBookingsService,
  ) {}
  @Get('search')
  @ApiOperation({
    summary: 'HTL-11, HTL-12: Search feasible whole-stay hotel inventory',
  })
  @ApiOkResponse({ type: SearchPageDto })
  search(@Query() q: HotelSearchDto) {
    return this.searchService.search({
      ...q,
      cityId: q.cityId ? objectId(q.cityId) : undefined,
      countryId: q.countryId ? objectId(q.countryId) : undefined,
    });
  }
  @Post()
  @UseGuards(HotelAccessGuard)
  @ApiCookieAuth(ACCESS_COOKIE)
  @ApiOperation({
    summary: 'HTL-01: Admin creates a hotel',
    description: hotelIdentityDescription,
  })
  @ApiCreatedResponse({ type: HotelResponseDto })
  create(@CurrentHotelActor() actor: Actor, @Body() input: CreateHotelDto) {
    return this.hotels.create(actor, input);
  }
  @Get(':id/reservations')
  @UseGuards(HotelAccessGuard)
  @ApiCookieAuth(ACCESS_COOKIE)
  @ApiOperation({
    summary: 'HTL-22: Assigned moderator views reservations',
    description: hotelIdentityDescription,
  })
  @ApiOkResponse({ type: HotelReservationsDto })
  reservations(
    @CurrentHotelActor() actor: Actor,
    @Param('id') id: string,
    @Query() q: HotelReservationListDto,
  ) {
    return this.bookings.listHotel(actor, objectId(id), q);
  }
  @Put(':id/policies')
  @UseGuards(HotelAccessGuard)
  @ApiCookieAuth(ACCESS_COOKIE)
  @ApiOperation({
    summary: 'HTL-09, HTL-10: Set check-in/out and cancellation tiers',
    description: hotelIdentityDescription,
  })
  @ApiOkResponse({ type: HotelResponseDto })
  policies(
    @CurrentHotelActor() actor: Actor,
    @Param('id') id: string,
    @Body() input: HotelPoliciesDto,
  ) {
    return this.hotels.setPolicies(actor, objectId(id), input);
  }
  @Get(':id')
  @UseGuards(OptionalHotelAccessGuard)
  @ApiCookieAuth(ACCESS_COOKIE)
  @ApiOperation({
    summary: 'HTL-02: Public hotel details and optional dated rooms',
    description:
      'An inactive hotel is a 404, except for an admin and the moderator assigned to it. Sign-in is optional.',
  })
  @ApiOkResponse({ type: HotelResponseDto })
  detail(
    @Param('id') id: string,
    @Query() q: HotelDetailsDto,
    @CurrentHotelActor() actor?: Actor,
  ) {
    return this.hotels.detail(
      objectId(id),
      { start: q.checkIn, end: q.checkOut },
      actor,
    );
  }
  @Patch(':id')
  @UseGuards(HotelAccessGuard)
  @ApiCookieAuth(ACCESS_COOKIE)
  @ApiOperation({
    summary: 'HTL-01: Assigned moderator edits hotel',
    description: hotelIdentityDescription,
  })
  @ApiOkResponse({ type: HotelResponseDto })
  update(
    @CurrentHotelActor() actor: Actor,
    @Param('id') id: string,
    @Body() input: UpdateHotelDto,
  ) {
    return this.hotels.update(actor, objectId(id), input);
  }
}
