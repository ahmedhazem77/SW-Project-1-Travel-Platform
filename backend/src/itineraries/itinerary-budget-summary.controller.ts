
import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

import type { Request } from 'express';

import { ItinerariesService } from './itineraries.service';

import { ItinerariesLocalTestGuard } from
  './guards/itineraries-local-test.guard';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
  };
};

@ApiTags('Itinerary Budget Summary')
@Controller('itineraries/:id/budget-summary')
@UseGuards(ItinerariesLocalTestGuard)
export class ItineraryBudgetSummaryController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Calculate itinerary budget summary',
  })
  getBudgetSummary(
    @Param('id') itineraryId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.calculateBudget(
      itineraryId,
      req.user.userId,
    );
  }

  @Get('converted')
  @ApiOperation({
    summary: 'Convert itinerary budget to selected currency',
  })
  @ApiQuery({
    name: 'currency',
    required: true,
    type: String,
    example: 'USD',
    description: 'Target ISO currency code',
  })
  getConvertedBudget(
    @Param('id') itineraryId: string,
    @Query('currency') currency: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.calculateConvertedBudget(
      itineraryId,
      req.user.userId,
      currency,
    );
  }
}
