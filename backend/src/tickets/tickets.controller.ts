import { Controller, Get, Param, Query, Res, StreamableFile, UsePipes } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiExtraModels,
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
 * /flight-bookings is Member 2's prefix, so this route lives in Member 6's own
 * controller (no controller-level prefix).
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
}
