import { Controller, Get, Param, Res, StreamableFile } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Types } from 'mongoose';
import { Auth, CurrentUser, Role } from '../common/auth-placeholders';
import type { AuthUser } from '../common/auth-placeholders';
import { renderETicketPdf } from './e-ticket-pdf';
import { TicketsService } from './tickets.service';

/**
 * /flight-bookings is Member 2's prefix, so this route lives in Member 6's own
 * controller (no controller-level prefix). Member 2 serves the same data as
 * JSON at GET /flight-bookings/:id/e-ticket; this is the PDF.
 */
@ApiTags('Flight Tickets')
@Controller()
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Get('flight-bookings/:id/e-ticket/pdf')
  @Auth(Role.USER, Role.ADMIN)
  @ApiOperation({
    summary: 'FLT-23: Download the e-ticket of a confirmed flight booking as a PDF',
    description:
      'Booking owner. Built from the same data as GET /flight-bookings/{id}/e-ticket (JSON, Member 2). ' +
      'Departure/arrival times are shown in each airport\'s local IANA time zone. ' +
      'Passenger names are printed in passport (Latin) spelling; the PDF font supports Latin characters only.',
  })
  @ApiParam({ name: 'id', type: String, description: 'Flight booking id' })
  @ApiProduces('application/pdf')
  @ApiOkResponse({
    description: 'PDF file',
    content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
  })
  @ApiBadRequestResponse({ description: 'Invalid ObjectId' })
  @ApiNotFoundResponse({ description: 'Booking not found or not yours' })
  @ApiConflictResponse({ description: 'Booking is not confirmed' })
  @ApiServiceUnavailableResponse({ description: 'Flight bookings module not connected yet (Member 2)' })
  async eTicketPdf(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const ticket = await this.tickets.getETicket(id, user);
    const pdf = await renderETicketPdf(ticket);
    res.setHeader('Content-Disposition', `attachment; filename="e-ticket-${ticket.reference}.pdf"`);
    return new StreamableFile(pdf, { type: 'application/pdf', length: pdf.length });
  }
}
