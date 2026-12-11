import {
  Controller,
  Get,
  Param,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import {
  CurrentUser,
  OptionalAuth,
} from '../common/auth-placeholders';
import type { AuthUser } from '../common/auth-placeholders';
import { ItineraryPdfService } from './itinerary-pdf.service';

@ApiTags('Itineraries')
@Controller('itineraries/:id/pdf')
export class ItineraryPdfController {
  constructor(private readonly pdf: ItineraryPdfService) {}

  @Get()
  @OptionalAuth()
  @ApiOperation({ security: [{}, { cookie: [] }] })
  @ApiProduces('application/pdf')
  @ApiResponse({
    status: 200,
    description:
      'ITN-28: PDF of the itinerary with days, activities, linked bookings and budget. Owner for private itineraries; anyone for public ones.',
    content: {
      'application/pdf': { schema: { type: 'string', format: 'binary' } },
    },
  })
  async export(
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
    @CurrentUser() user?: AuthUser,
  ): Promise<StreamableFile> {
    const { pdf, filename } = await this.pdf.render(id, user?.id.toString());
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      length: pdf.length,
    });
  }
}
