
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

import { AddTransportCostDto } from './dto/add-transport-cost.dto';
import { UpdateTransportCostDto } from './dto/update-transport-cost.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ApiItineraryOperation } from './itinerary-swagger.decorator';
import { ItineraryResponseDto } from './dto/itinerary-response.dto';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
  };
};

@ApiTags('Itinerary Transportation')
@Controller('itineraries/:id/transport-costs')
@UseGuards(JwtAuthGuard)
export class ItineraryTransportController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Post()
  @ApiItineraryOperation({
    requirement: 'ITN-16',
    summary: 'Add an intercity transport expense',
    description:
      'Adds a transport expense with a required itinerary day ID and transport mode.',
    request: AddTransportCostDto,
    response: ItineraryResponseDto,
    successStatus: 201,
    params: ['id'],
  })
  addTransportCost(
    @Param('id') itineraryId: string,
    @Body() dto: AddTransportCostDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.addTransportCost(
      itineraryId,
      req.user.userId,
      dto,
    );
  }

  @Patch(':transportId')
  @ApiItineraryOperation({
    requirement: 'ITN-16',
    summary: 'Update an intercity transport expense',
    description: 'Updates an owned transport expense.',
    request: UpdateTransportCostDto,
    response: ItineraryResponseDto,
    params: ['id', 'transportId'],
  })
  updateTransportCost(
    @Param('id') itineraryId: string,
    @Param('transportId') transportId: string,
    @Body() dto: UpdateTransportCostDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.updateTransportCost(
      itineraryId,
      transportId,
      req.user.userId,
      dto,
    );
  }

  @Delete(':transportId')
  @ApiItineraryOperation({
    requirement: 'ITN-16',
    summary: 'Delete an intercity transport expense',
    description: 'Deletes an owned transport expense.',
    response: ItineraryResponseDto,
    params: ['id', 'transportId'],
  })
  deleteTransportCost(
    @Param('id') itineraryId: string,
    @Param('transportId') transportId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.deleteTransportCost(
      itineraryId,
      transportId,
      req.user.userId,
    );
  }
}
