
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

import { AddDayDto } from './dto/add-day.dto';
import { UpdateDayDto } from './dto/update-day.dto';
import { ReorderDaysDto } from './dto/reorder-days.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ApiItineraryOperation } from './itinerary-swagger.decorator';
import { ItineraryResponseDto } from './dto/itinerary-response.dto';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
  };
};

@ApiTags('Itinerary Days')
@Controller('itineraries/:id/days')
@UseGuards(JwtAuthGuard)
export class ItineraryDaysController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Post()
  @ApiItineraryOperation({
    requirement: 'ITN-05',
    summary: 'Add an itinerary day',
    description: 'Adds a day with a validated city ID to an owned itinerary.',
    request: AddDayDto,
    response: ItineraryResponseDto,
    successStatus: 201,
    params: ['id'],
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
  @ApiItineraryOperation({
    requirement: 'ITN-08',
    summary: 'Reorder itinerary days',
    description: 'Reorders every itinerary day without changing day data.',
    request: ReorderDaysDto,
    response: ItineraryResponseDto,
    params: ['id'],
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
  @ApiItineraryOperation({
    requirement: 'ITN-05',
    summary: 'Update an itinerary day',
    description: 'Updates the city or notes of an owned itinerary day.',
    request: UpdateDayDto,
    response: ItineraryResponseDto,
    params: ['id', 'dayId'],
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
  @ApiItineraryOperation({
    requirement: 'ITN-07',
    summary: 'Delete an itinerary day',
    description:
      'Deletes a day only when no transport expense is assigned to it; remaining days are renumbered.',
    response: ItineraryResponseDto,
    params: ['id', 'dayId'],
    conflict: true,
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
