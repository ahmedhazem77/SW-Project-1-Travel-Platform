import { Controller, Get, Param, Query, Res, StreamableFile, UsePipes } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiServiceUnavailableResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Types } from 'mongoose';
import { Auth, CurrentUser, Role } from '../common/auth-placeholders';
import type { AuthUser } from '../common/auth-placeholders';
import { AppValidationPipe } from '../common/validation.pipe';
import { ETicketDto, ETicketFormat, ETicketQueryDto } from './dto/e-ticket.dto';
import { renderETicketPdf } from './e-ticket-pdf';
import { TicketsService } from './tickets.service';

const UNAVAILABLE = { description: 'Flight bookings module not connected yet (Member 2)' };

/**
 * /flight-bookings and /flights are Member 2's prefixes, so these routes live in
 * Member 6's own controller (no controller-level prefix).
 */
@ApiTags('Flight Tickets')
@ApiExtraModels(ETicketDto)
@Controller()
@UsePipes(AppValidationPipe)
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Get('flight-bookings/:id/e-ticket')
  @Auth(Role.USER, Role.ADMIN)
  @ApiOperation({
    summary: 'FLT-23: Download the e-ticket of a confirmed flight booking (PDF, or ?format=json)',
    description:
      'Booking owner or admin. Departure/arrival times are shown in each airport\'s local IANA time zone. ' +
      'Passenger names are printed in passport (Latin) spelling; the PDF font supports Latin characters only.',
  })
  @ApiParam({ name: 'id', description: 'Flight booking id' })
  @ApiProduces('application/pdf', 'application/json')
  @ApiOkResponse({
    description: 'PDF file (default) or the same data as JSON',
    content: {
      'application/pdf': { schema: { type: 'string', format: 'binary' } },
      'application/json': { schema: { $ref: getSchemaPath(ETicketDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid ObjectId or format' })
  @ApiNotFoundResponse({ description: 'Booking not found or not yours' })
  @ApiConflictResponse({ description: 'Booking is not confirmed' })
  @ApiServiceUnavailableResponse(UNAVAILABLE)
  async eTicket(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @Query() query: ETicketQueryDto,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ETicketDto | StreamableFile> {
    const ticket = await this.tickets.getETicket(id, user);
    if (query.format === ETicketFormat.JSON) return ticket;

    const pdf = await renderETicketPdf(ticket);
    res.setHeader('Content-Disposition', `attachment; filename="e-ticket-${ticket.reference}.pdf"`);
    return new StreamableFile(pdf, { type: 'application/pdf', length: pdf.length });
  }

  @Get('flights/:id/passengers/export')
  @Auth(Role.ADMIN, Role.AIRLINE_MODERATOR)
  @ApiOperation({
    summary: 'FLT-29: Export the confirmed passengers of a flight as CSV',
    description:
      'Admins, or the moderator of the airline operating the flight. NOTE: until the airline ' +
      'moderator assignment check is connected, only admins can export (moderators get 403).',
  })
  @ApiParam({ name: 'id', description: 'Flight id' })
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'CSV file', content: { 'text/csv': { schema: { type: 'string', format: 'binary' } } } })
  @ApiBadRequestResponse({ description: 'Invalid ObjectId' })
  @ApiForbiddenResponse({ description: 'Not an admin or the moderator of this flight\'s airline' })
  @ApiNotFoundResponse({ description: 'Flight not found' })
  @ApiServiceUnavailableResponse(UNAVAILABLE)
  async exportPassengers(
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { filename, csv } = await this.tickets.exportPassengers(id, user);
    const body = Buffer.from(csv, 'utf8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return new StreamableFile(body, { type: 'text/csv; charset=utf-8', length: body.length });
  }
}
