import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UsePipes,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentFlightActor, Protected } from './flight-access.guard';
import type { FlightActor } from './flight-dependencies';
import { ApiErrors, flightValidation, ParseObjectIdPipe } from './flight-http';
import { PaginationQueryDto } from './dto/pagination.dto';
import { FlightSearchQueryDto, FlightSearchResponseDto } from './dto/flight-search.dto';
import {
  CancelFlightDto,
  CreateCabinDto,
  CreateFlightDto,
  FlightCancelResponseDto,
  FlightResponseDto,
  UpdateCabinDto,
  UpdateFlightDto,
} from './dto/flight.dto';
import { FlightSearchService } from './flight-search.service';
import { FlightsService } from './flights.service';

@ApiTags('Flights')
@Controller('flights')
@UsePipes(flightValidation)
export class FlightsController {
  constructor(
    private readonly flights: FlightsService,
    private readonly search: FlightSearchService,
  ) {}

  @Get('search')
  @ApiOperation({
    summary: 'FLT-11, FLT-12, FLT-15: Search one-way or round-trip flights',
    description:
      'Scheduled flights of active airlines with enough free seats. Filter by cabin and price (inclusive), ' +
      'sort by price, duration or departure time. Infants pay 10% and take no seat.',
  })
  @ApiOkResponse({ type: FlightSearchResponseDto })
  @ApiErrors(400, 404)
  searchFlights(@Query() query: FlightSearchQueryDto) {
    return this.search.search(query);
  }

  @Post()
  @Protected('airline_moderator')
  @ApiOperation({ summary: 'FLT-03: Create a flight for your airline (times are local to each airport)' })
  @ApiCreatedResponse({ type: FlightResponseDto })
  @ApiErrors(400, 404, 409)
  async create(@Body() dto: CreateFlightDto, @CurrentFlightActor() actor: FlightActor) {
    return this.flights.toResponse(await this.flights.create(dto, actor));
  }

  @Get('airline/:airlineId')
  @Protected('airline_moderator')
  @ApiOperation({ summary: 'FLT-03..06: The assigned moderator lists their airline flights (all statuses, newest first)' })
  @ApiErrors(400, 404)
  listForAirline(
    @Param('airlineId', ParseObjectIdPipe) airlineId: string,
    @Query() query: PaginationQueryDto,
    @CurrentFlightActor() actor: FlightActor,
  ) {
    return this.flights.listForAirline(airlineId, actor, query.page, query.limit);
  }

  @Get(':id')
  @ApiOperation({ summary: 'FLT-17: Flight details with cabins, seats left, baggage and cancellation policy' })
  @ApiOkResponse({ type: FlightResponseDto })
  @ApiErrors(400, 404)
  details(@Param('id', ParseObjectIdPipe) id: string) {
    return this.flights.getDetails(id);
  }

  @Patch(':id')
  @Protected('airline_moderator')
  @ApiOperation({ summary: 'FLT-05: Change the times of a scheduled flight (confirmed passengers are notified)' })
  @ApiOkResponse({ type: FlightResponseDto })
  @ApiErrors(400, 404, 409)
  async update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateFlightDto,
    @CurrentFlightActor() actor: FlightActor,
  ) {
    return this.flights.toResponse(await this.flights.updateTimes(id, dto, actor));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Protected('airline_moderator')
  @ApiOperation({
    summary: 'FLT-06: Cancel a scheduled flight',
    description:
      'Releases holds, expires unpaid bookings and cancels confirmed bookings with a 100% refund. Safe to call again.',
  })
  @ApiOkResponse({ type: FlightCancelResponseDto })
  @ApiErrors(404, 409)
  async cancel(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: CancelFlightDto,
    @CurrentFlightActor() actor: FlightActor,
  ) {
    const { flight, affected } = await this.flights.cancel(id, dto, actor);
    return { flight: await this.flights.toResponse(flight), affected };
  }

  @Post(':id/cabins')
  @Protected('airline_moderator')
  @ApiOperation({ summary: 'FLT-04: Add a cabin class with seats, price and free baggage' })
  @ApiCreatedResponse({ type: FlightResponseDto })
  @ApiErrors(400, 404, 409)
  async addCabin(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: CreateCabinDto,
    @CurrentFlightActor() actor: FlightActor,
  ) {
    return this.flights.toResponse(await this.flights.addCabin(id, dto, actor));
  }

  @Patch(':id/cabins/:cabinId')
  @Protected('airline_moderator')
  @ApiOperation({ summary: 'FLT-04, FLT-05: Change cabin price, seats or baggage allowance' })
  @ApiOkResponse({ type: FlightResponseDto })
  @ApiErrors(400, 404, 409)
  async updateCabin(
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('cabinId', ParseObjectIdPipe) cabinId: string,
    @Body() dto: UpdateCabinDto,
    @CurrentFlightActor() actor: FlightActor,
  ) {
    return this.flights.toResponse(await this.flights.updateCabin(id, cabinId, dto, actor));
  }
}
