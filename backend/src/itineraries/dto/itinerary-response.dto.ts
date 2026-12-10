import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ItineraryErrorResponseDto {
  @ApiProperty({ example: 400 })
  statusCode!: number;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: 'Validation failed',
  })
  message!: string | string[];

  @ApiProperty({ example: 'Bad Request' })
  error!: string;
}

export class ItineraryPaginationResponseDto {
  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 22 })
  total!: number;

  @ApiProperty({ example: 3 })
  totalPages!: number;
}

export class CurrencyBudgetSummaryResponseDto {
  @ApiProperty({ example: 'EUR' })
  currency!: string;

  @ApiProperty()
  foodMinor!: number;

  @ApiProperty()
  accommodationMinor!: number;

  @ApiProperty()
  localTransportationMinor!: number;

  @ApiProperty()
  activitiesMinor!: number;

  @ApiProperty()
  intercityTransportationMinor!: number;

  @ApiProperty()
  totalMinor!: number;
}

export class DayBudgetSummaryResponseDto {
  @ApiProperty()
  dayId!: string;

  @ApiProperty()
  order!: number;

  @ApiProperty({ type: [CurrencyBudgetSummaryResponseDto] })
  currencies!: CurrencyBudgetSummaryResponseDto[];
}

export class BudgetSummaryResponseDto {
  @ApiProperty()
  itineraryId!: string;

  @ApiProperty({ type: [CurrencyBudgetSummaryResponseDto] })
  currencies!: CurrencyBudgetSummaryResponseDto[];

  @ApiProperty({ type: [DayBudgetSummaryResponseDto] })
  days!: DayBudgetSummaryResponseDto[];
}

export class PublicItineraryAuthorDto {
  @ApiProperty({ description: 'Public author account ID' })
  id!: string;

  @ApiProperty({ description: 'Author display name' })
  name!: string;
}

export class ItineraryResponseDto {
  @ApiProperty({ description: 'MongoDB itinerary ID' })
  _id!: string;

  @ApiProperty()
  ownerId!: string;

  @ApiProperty({ maxLength: 100 })
  title!: string;

  @ApiProperty({ type: [String] })
  countryIds!: string[];

  @ApiProperty({ format: 'date-time' })
  startDate!: string;

  @ApiProperty({ enum: ['private', 'public'] })
  visibility!: string;

  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description: 'Ordered days, activities, budgets and derived day dates',
  })
  days!: object[];

  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
  })
  transportCosts!: object[];

  @ApiPropertyOptional({ type: PublicItineraryAuthorDto })
  author?: PublicItineraryAuthorDto;
}

export class PublicItinerarySummaryDto {
  @ApiProperty()
  _id!: string;

  @ApiProperty({ type: PublicItineraryAuthorDto })
  author!: PublicItineraryAuthorDto;

  @ApiProperty({ maxLength: 100 })
  title!: string;

  @ApiProperty({ type: [String] })
  countryIds!: string[];

  @ApiProperty({ format: 'date-time' })
  startDate!: string;

  @ApiProperty({ enum: ['private', 'public'] })
  visibility!: string;

  @ApiProperty({ type: [String], description: 'Distinct city IDs visited across the days' })
  cityIds!: string[];

  @ApiProperty()
  dayCount!: number;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class ItineraryListResponseDto {
  @ApiProperty({ type: [ItineraryResponseDto] })
  data!: ItineraryResponseDto[];

  @ApiProperty({ type: ItineraryPaginationResponseDto })
  pagination!: ItineraryPaginationResponseDto;
}

export class PublicItinerarySearchResponseDto {
  @ApiProperty({ type: [PublicItinerarySummaryDto] })
  data!: PublicItinerarySummaryDto[];

  @ApiProperty({ type: ItineraryPaginationResponseDto })
  pagination!: ItineraryPaginationResponseDto;
}

export class ConvertedBudgetCategoryDto {
  @ApiProperty({ description: 'Integer minor units in targetCurrency' })
  foodMinor!: number;

  @ApiProperty({ description: 'Integer minor units in targetCurrency' })
  accommodationMinor!: number;

  @ApiProperty({ description: 'Integer minor units in targetCurrency' })
  localTransportationMinor!: number;

  @ApiProperty({ description: 'Integer minor units in targetCurrency' })
  activitiesMinor!: number;

  @ApiProperty({ description: 'Integer minor units in targetCurrency' })
  intercityTransportationMinor!: number;
}

export class ConvertedBudgetDayDto {
  @ApiProperty()
  dayId!: string;

  @ApiProperty()
  order!: number;

  @ApiProperty({ description: 'Integer minor units in targetCurrency' })
  totalMinor!: number;

  @ApiProperty({ type: ConvertedBudgetCategoryDto })
  categories!: ConvertedBudgetCategoryDto;
}

export class ConvertedBudgetResponseDto {
  @ApiProperty()
  itineraryId!: string;

  @ApiProperty({ example: 'EUR' })
  targetCurrency!: string;

  @ApiProperty({ description: 'Aggregate integer minor units' })
  totalMinor!: number;

  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description: 'Aggregate conversion details by original currency',
  })
  breakdown!: object[];

  @ApiProperty({ type: ConvertedBudgetCategoryDto })
  categoryTotals!: ConvertedBudgetCategoryDto;

  @ApiProperty({ type: [ConvertedBudgetDayDto] })
  days!: ConvertedBudgetDayDto[];

  @ApiPropertyOptional({ nullable: true, format: 'date' })
  rateDate!: string | null;
}
