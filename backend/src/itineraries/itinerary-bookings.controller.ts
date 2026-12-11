import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LinkBookingDto } from './dto/link-booking.dto';
import { ItineraryBookingsService } from './itinerary-bookings.service';
import { ApiItineraryOperation } from './itinerary-swagger.decorator';
import { ItineraryResponseDto } from './dto/itinerary-response.dto';

type AuthenticatedRequest = Request & { user: { userId: string } };

@ApiTags('Itineraries')
@Controller('itineraries/:id/bookings')
@UseGuards(JwtAuthGuard)
export class ItineraryBookingsController {
  constructor(private readonly bookings: ItineraryBookingsService) {}

  @Get()
  @ApiItineraryOperation({
    requirement: 'ITN-27',
    summary: 'List bookings linked to an itinerary',
    description: 'Returns the linked flight and hotel bookings of the owner.',
    response: ItineraryResponseDto,
    params: ['id'],
    notFound: true,
  })
  list(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.bookings.list(id, req.user.userId);
  }

  @Post()
  @ApiItineraryOperation({
    requirement: 'ITN-27',
    summary: 'Link a confirmed booking to an itinerary day',
    description:
      'Links a confirmed flight or hotel booking of the owner to a day. Its price feeds the budget summary (hotels as accommodation, flights as intercity transport).',
    request: LinkBookingDto,
    response: ItineraryResponseDto,
    successStatus: HttpStatus.CREATED,
    params: ['id'],
    notFound: true,
    conflict: true,
  })
  link(
    @Param('id') id: string,
    @Body() dto: LinkBookingDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.bookings.link(id, req.user.userId, dto);
  }

  @Delete(':linkId')
  @ApiItineraryOperation({
    requirement: 'ITN-27',
    summary: 'Unlink a booking from an itinerary',
    description: 'Removes the link and its budget contribution; the booking itself is untouched.',
    response: ItineraryResponseDto,
    params: ['id', 'linkId'],
    notFound: true,
  })
  unlink(
    @Param('id') id: string,
    @Param('linkId') linkId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.bookings.unlink(id, linkId, req.user.userId);
  }
}
