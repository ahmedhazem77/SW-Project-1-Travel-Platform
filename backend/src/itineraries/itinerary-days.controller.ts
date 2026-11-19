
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

import { AddDayDto } from './dto/add-day.dto';
import { UpdateDayDto } from './dto/update-day.dto';
import { ReorderDaysDto } from './dto/reorder-days.dto';

import { ItinerariesLocalTestGuard } from
  './guards/itineraries-local-test.guard';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
  };
};

@ApiTags('Itinerary Days')
@Controller('itineraries/:id/days')
@UseGuards(ItinerariesLocalTestGuard)
export class ItineraryDaysController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Add a day to an itinerary',
  })
  addDay(
    @Param('id') itineraryId: string,
    @Body() dto: AddDayDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.addDay(
      itineraryId,
      req.user.userId,
      dto,
    );
  }

  @Patch('reorder')
  @ApiOperation({
    summary: 'Reorder itinerary days',
  })
  reorderDays(
    @Param('id') itineraryId: string,
    @Body() dto: ReorderDaysDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.reorderDays(
      itineraryId,
      req.user.userId,
      dto,
    );
  }

  @Patch(':dayId')
  @ApiOperation({
    summary: 'Update an itinerary day',
  })
  updateDay(
    @Param('id') itineraryId: string,
    @Param('dayId') dayId: string,
    @Body() dto: UpdateDayDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.updateDay(
      itineraryId,
      dayId,
      req.user.userId,
      dto,
    );
  }

  @Delete(':dayId')
  @ApiOperation({
    summary: 'Delete an itinerary day',
  })
  deleteDay(
    @Param('id') itineraryId: string,
    @Param('dayId') dayId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.deleteDay(
      itineraryId,
      dayId,
      req.user.userId,
    );
  }
}
