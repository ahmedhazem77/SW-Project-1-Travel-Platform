import { Controller, Get, Query, UsePipes } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrors, flightValidation } from './flight-http';
import { AirportQueryDto, AirportsService } from './airports.service';

@ApiTags('Airports')
@Controller('airports')
@UsePipes(flightValidation)
export class AirportsController {
  constructor(private readonly airports: AirportsService) {}

  @Get()
  @ApiOperation({ summary: 'FLT-02: Read-only airport list with IANA time zones' })
  @ApiOkResponse({ description: 'Page of airports' })
  @ApiErrors(400)
  list(@Query() query: AirportQueryDto) {
    return this.airports.list(query);
  }
}
