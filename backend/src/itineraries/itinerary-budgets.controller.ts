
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
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type { Request } from 'express';

import { ItinerariesService } from './itineraries.service';

import { AddBudgetEntryDto } from './dto/add-budget-entry.dto';
import { UpdateBudgetEntryDto } from './dto/update-budget-entry.dto';

import { ItinerariesLocalTestGuard } from
  './guards/itineraries-local-test.guard';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
  };
};

@ApiTags('Itinerary Budgets')
@Controller('itineraries/:id/days/:dayId/budgets')
@UseGuards(ItinerariesLocalTestGuard)
export class ItineraryBudgetsController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Add a budget entry to an itinerary day',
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
  @ApiOperation({
    summary: 'Update an itinerary budget entry',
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
  @ApiOperation({
    summary: 'Delete an itinerary budget entry',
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
