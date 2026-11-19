
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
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

import { CreateItineraryDto } from './dto/create-itinerary.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { SearchPublicItinerariesDto } from './dto/search-public-itineraries.dto';

import { ItinerariesLocalTestGuard } from
  './guards/itineraries-local-test.guard';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
  };
};

@ApiTags('Itineraries')
@Controller('itineraries')
export class ItinerariesController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  // PUBLIC SEARCH â€” no authentication required
  @Get('public')
  @ApiOperation({
    summary: 'Search public itineraries',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    type: String,
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    example: 1,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 10,
  })
  searchPublic(
    @Query() dto: SearchPublicItinerariesDto,
  ) {
    return this.itinerariesService.searchPublicItineraries(dto);
  }


// 
@Get('public/:id')
@ApiOperation({
  summary: 'View a public itinerary by ID',
})
findPublicItinerary(
  @Param('id') itineraryId: string,
) {
  return this.itinerariesService.findPublicItinerary(
    itineraryId,
  );
}


  // CREATE ITINERARY
  @Post()
  @UseGuards(ItinerariesLocalTestGuard)
  @ApiOperation({
    summary: 'Create a new itinerary',
  })
  create(
    @Body() dto: CreateItineraryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.create(
      dto,
      req.user.userId,
    );
  }

  // GET MY ITINERARIES
  @Get('my')
  @UseGuards(ItinerariesLocalTestGuard)
  @ApiOperation({
    summary: 'Get my itineraries',
  })
  findMine(
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.findMyItineraries(
      req.user.userId,
    );
  }

  // GET ONE ITINERARY
  @Get(':id')
  @UseGuards(ItinerariesLocalTestGuard)
  @ApiOperation({
    summary: 'Get an itinerary by ID',
  })
  findOne(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.findOne(
      id,
      req.user.userId,
    );
  }

  // UPDATE ITINERARY
  @Patch(':id')
  @UseGuards(ItinerariesLocalTestGuard)
  @ApiOperation({
    summary: 'Update an itinerary',
  })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateItineraryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.update(
      id,
      req.user.userId,
      dto,
    );
  }

  // DELETE ITINERARY
  @Delete(':id')
  @UseGuards(ItinerariesLocalTestGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete an itinerary',
  })
  remove(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.remove(
      id,
      req.user.userId,
    );
  }


@Post(':id/clone')
@UseGuards(ItinerariesLocalTestGuard)
@ApiOperation({
  summary: 'Clone a public itinerary into a private copy',
})
cloneItinerary(
  @Param('id') itineraryId: string,
  @Req() req: AuthenticatedRequest,
) {
  return this.itinerariesService.clonePublicItinerary(
    itineraryId,
    req.user.userId,
  );
}
}
