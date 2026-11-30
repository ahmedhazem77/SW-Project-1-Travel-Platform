import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  UsePipes,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentFlightActor, Protected } from '../flights/flight-access.guard';
import type { FlightActor } from '../flights/flight-dependencies';
import {
  ApiErrors,
  flightValidation,
  ParseObjectIdPipe,
} from '../flights/flight-http';
import { AirlinesService } from './airlines.service';
import {
  AirlineResponseDto,
  BaggagePolicyDto,
  CancellationPolicyDto,
  CreateAirlineDto,
  UpdateAirlineDto,
} from './dto/airline.dto';

@ApiTags('Airlines')
@Controller('airlines')
@UsePipes(flightValidation)
export class AirlinesController {
  constructor(private readonly airlines: AirlinesService) {}

  @Post()
  @Protected('admin')
  @ApiOperation({ summary: 'FLT-01: Admin creates an airline profile' })
  @ApiCreatedResponse({ type: AirlineResponseDto })
  @ApiErrors(400, 409)
  async create(@Body() dto: CreateAirlineDto) {
    return AirlinesService.toResponse(await this.airlines.create(dto));
  }

  @Get(':id')
  @ApiOperation({ summary: 'FLT-01: Airline profile with its baggage and cancellation policies' })
  @ApiOkResponse({ type: AirlineResponseDto })
  @ApiErrors(400, 404)
  async findOne(@Param('id', ParseObjectIdPipe) id: string) {
    return AirlinesService.toResponse(await this.airlines.findById(id));
  }

  @Patch(':id')
  @Protected('airline_moderator')
  @ApiOperation({ summary: 'FLT-01: Assigned moderator edits name, code or logo' })
  @ApiOkResponse({ type: AirlineResponseDto })
  @ApiErrors(400, 404, 409)
  async update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateAirlineDto,
    @CurrentFlightActor() actor: FlightActor,
  ) {
    return AirlinesService.toResponse(await this.airlines.update(id, dto, actor));
  }

  @Put(':id/baggage-policy')
  @HttpCode(200)
  @Protected('airline_moderator')
  @ApiOperation({ summary: 'FLT-04, FLT-08: Set extra bag price and limit (bumps the policy version)' })
  @ApiOkResponse({ type: AirlineResponseDto })
  @ApiErrors(400, 404)
  async putBaggagePolicy(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: BaggagePolicyDto,
    @CurrentFlightActor() actor: FlightActor,
  ) {
    return AirlinesService.toResponse(await this.airlines.putBaggagePolicy(id, dto, actor));
  }

  @Put(':id/cancellation-policy')
  @HttpCode(200)
  @Protected('airline_moderator')
  @ApiOperation({ summary: 'FLT-09: Set refund tiers by days before departure (bumps the policy version)' })
  @ApiOkResponse({ type: AirlineResponseDto })
  @ApiErrors(400, 404)
  async putCancellationPolicy(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: CancellationPolicyDto,
    @CurrentFlightActor() actor: FlightActor,
  ) {
    return AirlinesService.toResponse(
      await this.airlines.putCancellationPolicy(id, dto, actor),
    );
  }
}
