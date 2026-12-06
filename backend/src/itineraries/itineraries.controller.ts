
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
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

import type { Request } from 'express';
import { Role } from '../enums/role.enum';

import { ItinerariesService } from './itineraries.service';

import { CreateItineraryDto } from './dto/create-itinerary.dto';
import { UpdateItineraryDto } from './dto/update-itinerary.dto';
import { SearchPublicItinerariesDto } from './dto/search-public-itineraries.dto';
import { FindMyItinerariesDto } from './dto/find-my-itineraries.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ApiItineraryOperation } from './itinerary-swagger.decorator';
import {
  ItineraryListResponseDto,
  ItineraryResponseDto,
  PublicItinerarySearchResponseDto,
} from './dto/itinerary-response.dto';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
    role: Role;
  };
};

@ApiTags('Itineraries')
@Controller('itineraries')
export class ItinerariesController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  // Public browsing remains unauthenticated.
  @Get(['public', 'public/search'])
  @ApiItineraryOperation({
    requirement: 'ITN-21',
    summary: 'Search public itineraries',
    description:
      'Searches public itineraries by title, country, or city keyword and supports country ID, city ID, duration, and pagination filters.',
    response: PublicItinerarySearchResponseDto,
    authenticated: false,
  })
  @ApiQuery({
    name: 'search',
    required: false,
    type: String,
    description:
      'Case-insensitive keyword matched against itinerary title, country name/code, or itinerary city name/code.',
  })
  @ApiQuery({
    name: 'countryId',
    required: false,
    type: String,
    description: 'Filter by country MongoDB ID.',
  })
  @ApiQuery({
    name: 'cityId',
    required: false,
    type: String,
    description: 'Filter by itinerary city MongoDB ID.',
  })
  @ApiQuery({
    name: 'minDays',
    required: false,
    type: Number,
    description: 'Minimum duration in days.',
  })
  @ApiQuery({
    name: 'maxDays',
    required: false,
    type: Number,
    description: 'Maximum duration in days.',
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


  @Get('public/:id')
  @ApiItineraryOperation({
    requirement: 'ITN-21',
    summary: 'View a public itinerary',
    description:
      'Returns a read-only public itinerary, derived day dates, and non-sensitive author display information.',
    response: ItineraryResponseDto,
    authenticated: false,
    params: ['id'],
    notFound: true,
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
  @UseGuards(JwtAuthGuard)
  @ApiItineraryOperation({
    requirement: 'ITN-01',
    summary: 'Create an itinerary',
    description:
      'Creates an itinerary for the authenticated owner. Title, start date, and at least one country ID are validated.',
    request: CreateItineraryDto,
    response: ItineraryResponseDto,
    successStatus: HttpStatus.CREATED,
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

  // GET MY ITINERARIES (the root path is the canonical listing endpoint).
  @Get(['', 'my'])
  @UseGuards(JwtAuthGuard)
  @ApiItineraryOperation({
    requirement: 'ITN-03',
    summary: 'List the authenticated user itineraries',
    description:
      'Returns the owner’s itineraries newest-updated-first with pagination. /my is a compatibility alias.',
    response: ItineraryListResponseDto,
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 10 })
  findMine(
    @Query() dto: FindMyItinerariesDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.findMyItineraries(
      req.user.userId,
      dto,
    );
  }

  // GET ONE ITINERARY
  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiItineraryOperation({
    requirement: 'ITN-03',
    summary: 'Get an owned itinerary',
    description: 'Returns itinerary details to the owner, or to an administrator when the itinerary is hidden for moderation.',
    response: ItineraryResponseDto,
    params: ['id'],
  })
  findOne(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.findOne(
      id,
      req.user.userId,
      req.user.role === Role.ADMIN,
    );
  }

  // UPDATE ITINERARY
  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiItineraryOperation({
    requirement: 'ITN-01, ITN-20',
    summary: 'Update itinerary details and visibility',
    description:
      'Updates the authenticated owner’s itinerary and optionally its public/private visibility.',
    request: UpdateItineraryDto,
    response: ItineraryResponseDto,
    params: ['id'],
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
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiItineraryOperation({
    requirement: 'ITN-01',
    summary: 'Delete an itinerary',
    description: 'Deletes the authenticated owner’s itinerary.',
    response: ItineraryResponseDto,
    successStatus: HttpStatus.NO_CONTENT,
    params: ['id'],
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
  @UseGuards(JwtAuthGuard)
  @ApiItineraryOperation({
    requirement: 'ITN-21',
    summary: 'Clone a public itinerary',
    description:
      'Creates an independent private copy and records the original author attribution.',
    response: ItineraryResponseDto,
    successStatus: HttpStatus.CREATED,
    params: ['id'],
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
