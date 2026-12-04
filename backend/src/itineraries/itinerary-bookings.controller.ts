import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Req,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LinkBookingDto } from './dto/link-booking.dto';
import { ItineraryResponseDto } from './dto/itinerary-response.dto';
import { ItineraryBookingsService } from './itinerary-bookings.service';
import { ItineraryPdfService } from './itinerary-pdf.service';
import { ApiItineraryOperation } from './itinerary-swagger.decorator';

type AuthenticatedRequest = Request & { user: { userId: string } };

@ApiTags('Itineraries')
@Controller('itineraries/:id')
@UseGuards(JwtAuthGuard)
export class ItineraryBookingsController {
  constructor(
    private readonly bookings: ItineraryBookingsService,
    private readonly pdf: ItineraryPdfService,
  ) {}

  @Post('bookings')
  @ApiItineraryOperation({
    requirement: 'ITN-27',
    summary: 'Link a confirmed booking to an itinerary day',
    description:
      'Adds an activity and a budget entry (booking currency and amount) to the day. The itinerary and the booking must both belong to the caller; a booking links once.',
    request: LinkBookingDto,
    response: ItineraryResponseDto,
    successStatus: 201,
    params: ['id'],
    conflict: true,
    notFound: true,
  })
  link(
    @Param('id') id: string,
    @Body() dto: LinkBookingDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.bookings.link(id, req.user.userId, dto);
  }

  @Get('pdf')
  @Header('Content-Type', 'application/pdf')
  @Header('Content-Disposition', 'attachment; filename="itinerary.pdf"')
  @ApiItineraryOperation({
    requirement: 'ITN-28',
    summary: 'Download the itinerary as a PDF',
    description:
      'Owner only. Returns application/pdf with days (city, date, activities and costs), intercity transport costs and the per-category and total budget. The built-in Helvetica font covers Latin text only; other characters are printed as "?".',
    response: ItineraryResponseDto,
    binaryContentType: 'application/pdf',
    params: ['id'],
  })
  async download(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return new StreamableFile(await this.pdf.render(id, req.user.userId));
  }
}
