
import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

import type { Request } from 'express';

import { ItinerariesService } from './itineraries.service';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ApiItineraryOperation } from './itinerary-swagger.decorator';
import {
  BudgetSummaryResponseDto,
  ConvertedBudgetResponseDto,
} from './dto/itinerary-response.dto';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
  };
};

@ApiTags('Itinerary Budget Summary')
@Controller('itineraries/:id/budget-summary')
@UseGuards(JwtAuthGuard)
export class ItineraryBudgetSummaryController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Get()
  @ApiItineraryOperation({
    requirement: 'ITN-14, ITN-18',
    summary: 'Get an itinerary budget summary',
    description:
      'Returns aggregate and per-day totals by original currency, including activity and transport costs.',
    response: BudgetSummaryResponseDto,
    params: ['id'],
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
  @ApiItineraryOperation({
    requirement: 'ITN-18',
    summary: 'Get the converted itinerary budget',
    description:
      'Converts aggregate, per-day, and per-category amounts to the requested or preferred currency and includes the exchange-rate date.',
    response: ConvertedBudgetResponseDto,
    params: ['id'],
    serviceUnavailable: true,
  })
  @ApiQuery({
    name: 'currency',
    required: false,
    type: String,
    example: 'USD',
    description: 'Target ISO currency code; defaults to the authenticated user preferred currency',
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

@ApiTags('Itinerary Budget Summary')
@Controller('itineraries/public/:id/budget-summary')
export class PublicItineraryBudgetSummaryController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Get('converted')
  @ApiItineraryOperation({
    requirement: 'ITN-18, ITN-21',
    summary: 'Get the converted budget of a public itinerary',
    description:
      'Converts a public itinerary budget to the requested currency (default USD) and includes the exchange-rate date. No authentication required.',
    response: ConvertedBudgetResponseDto,
    authenticated: false,
    params: ['id'],
    notFound: true,
    serviceUnavailable: true,
  })
  @ApiQuery({
    name: 'currency',
    required: false,
    type: String,
    example: 'USD',
    description: 'Target ISO currency code; defaults to USD',
  })
  getPublicConvertedBudget(
    @Param('id') itineraryId: string,
    @Query('currency') currency?: string,
  ) {
    return this.itinerariesService.calculatePublicConvertedBudget(
      itineraryId,
      currency,
    );
  }
}
