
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

import { AddTransportCostDto } from './dto/add-transport-cost.dto';
import { UpdateTransportCostDto } from './dto/update-transport-cost.dto';

import { ItinerariesLocalTestGuard } from
  './guards/itineraries-local-test.guard';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
  };
};

@ApiTags('Itinerary Transportation')
@Controller('itineraries/:id/transport-costs')
@UseGuards(ItinerariesLocalTestGuard)
export class ItineraryTransportController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Add an intercity transportation cost',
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
  @ApiOperation({
    summary: 'Update an intercity transportation cost',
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
  @ApiOperation({
    summary: 'Delete an intercity transportation cost',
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
