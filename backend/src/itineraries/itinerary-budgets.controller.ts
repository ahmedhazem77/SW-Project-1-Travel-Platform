
import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  ApiTags,
} from '@nestjs/swagger';

import type { Request } from 'express';

import { ItinerariesService } from './itineraries.service';

import { AddBudgetEntryDto } from './dto/add-budget-entry.dto';
import { UpdateBudgetEntryDto } from './dto/update-budget-entry.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ApiItineraryOperation } from './itinerary-swagger.decorator';
import { ItineraryResponseDto } from './dto/itinerary-response.dto';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
  };
};

@ApiTags('Itinerary Budgets')
@Controller('itineraries/:id/days/:dayId/budgets')
@UseGuards(JwtAuthGuard)
export class ItineraryBudgetsController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Post()
  @ApiItineraryOperation({
    requirement: 'ITN-14',
    summary: 'Add a budget entry to an itinerary day',
    description: 'Adds a validated category expense to an owned day.',
    request: AddBudgetEntryDto,
    response: ItineraryResponseDto,
    successStatus: 201,
    params: ['id', 'dayId'],
  })
  addBudget(
    @Param('id') itineraryId: string,
    @Param('dayId') dayId: string,
    @Body() dto: AddBudgetEntryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.addBudgetEntry(
      itineraryId,
      dayId,
      req.user.userId,
      dto,
    );
  }

  @Patch(':budgetId')
  @ApiItineraryOperation({
    requirement: 'ITN-14',
    summary: 'Update an itinerary budget entry',
    description: 'Updates a budget entry belonging to the authenticated owner.',
    request: UpdateBudgetEntryDto,
    response: ItineraryResponseDto,
    params: ['id', 'dayId', 'budgetId'],
  })
  updateBudget(
    @Param('id') itineraryId: string,
    @Param('dayId') dayId: string,
    @Param('budgetId') budgetId: string,
    @Body() dto: UpdateBudgetEntryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.updateBudgetEntry(
      itineraryId,
      dayId,
      budgetId,
      req.user.userId,
      dto,
    );
  }

  @Delete(':budgetId')
  @ApiItineraryOperation({
    requirement: 'ITN-14',
    summary: 'Delete an itinerary budget entry',
    description: 'Deletes a budget entry belonging to the authenticated owner.',
    response: ItineraryResponseDto,
    params: ['id', 'dayId', 'budgetId'],
  })
  deleteBudget(
    @Param('id') itineraryId: string,
    @Param('dayId') dayId: string,
    @Param('budgetId') budgetId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.deleteBudgetEntry(
      itineraryId,
      dayId,
      budgetId,
      req.user.userId,
    );
  }
}
