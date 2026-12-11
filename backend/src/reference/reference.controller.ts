import { Controller, Get, Query, Res, UsePipes } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiPaginatedResponse, Paginated } from '../common/pagination';
import { AppValidationPipe } from '../common/validation.pipe';
import type { Response } from 'express';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { arrayPageHeaders, paginateArray } from '../common/array-pagination';
import { CurrencyService } from './currency.service';
import {
  AttractionDto,
  AttractionsQueryDto,
  CitiesQueryDto,
  CityDto,
  CountryDto,
  CurrencyDto,
  ReferenceSearchQueryDto,
} from './dto/reference.dto';
import { ReferenceService } from './reference.service';

const SEEDED = 'Public, read-only. Seeded from the official reference datasets with `npm run seed:reference`.';

@ApiTags('Reference Data')
@Controller()
@UsePipes(AppValidationPipe)
export class ReferenceController {
  constructor(
    private readonly reference: ReferenceService,
    private readonly currencies: CurrencyService,
  ) {}

  @Get('countries')
  @ApiOperation({ summary: 'Reference data: list countries (Countries.csv)', description: `${SEEDED} Sorted by name.` })
  @ApiPaginatedResponse(CountryDto)
  @ApiBadRequestResponse({ description: 'Invalid query' })
  countries(@Query() query: ReferenceSearchQueryDto): Promise<Paginated<CountryDto>> {
    return this.reference.listCountries(query);
  }

  @Get('cities')
  @ApiOperation({
    summary: 'Reference data: list cities (Cities.csv)',
    description: `${SEEDED} Each city includes its country. Filter with ?country=EG. Sorted by name.`,
  })
  @ApiPaginatedResponse(CityDto)
  @ApiBadRequestResponse({ description: 'Invalid query' })
  cities(@Query() query: CitiesQueryDto): Promise<Paginated<CityDto>> {
    return this.reference.listCities(query);
  }

  @Get('attractions')
  @ApiOperation({
    summary: 'Reference data: list attractions (Attractions.csv)',
    description: `${SEEDED} Each attraction includes its city. Filter with ?city=cairo. Sorted by name.`,
  })
  @ApiPaginatedResponse(AttractionDto)
  @ApiBadRequestResponse({ description: 'Invalid query' })
  attractions(@Query() query: AttractionsQueryDto): Promise<Paginated<AttractionDto>> {
    return this.reference.listAttractions(query);
  }

  @Get('currencies')
  @ApiOperation({
    summary: 'Reference data: supported currencies (from Countries.csv)',
    description: `${SEEDED} Each currency with the countries that use it.`,
  })
  @ApiOkResponse({ type: [CurrencyDto], headers: arrayPageHeaders })
  async currencyList(@Query() query: PaginationQueryDto, @Res({ passthrough: true }) res: Response): Promise<CurrencyDto[]> {
    return paginateArray(await this.currencies.list(), query, res);
  }
}
