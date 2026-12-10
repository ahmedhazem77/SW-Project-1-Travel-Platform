import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import {
  Itinerary,
  ItinerarySchema,
} from './schemas/itinerary.schema';

import { ItinerariesController } from './itineraries.controller';
import { ItinerariesService } from './itineraries.service';
import { ExchangeRatesService } from './exchange-rates.service';
import { ItineraryDaysController } from './itinerary-days.controller';
import { ItineraryActivitiesController } from './itinerary-activities.controller';
import { ItineraryBudgetsController } from './itinerary-budgets.controller';
import { ItineraryTransportController } from './itinerary-transport.controller';
import {
  ItineraryBudgetSummaryController,
  PublicItineraryBudgetSummaryController,
} from './itinerary-budget-summary.controller';

import { FlightsModule } from '../flights/flights.module';
import { ItineraryFlightsController } from './itinerary-flights.controller';

import { HotelsModule } from '../hotels/hotels.module';
import { ItineraryHotelsController } from './itinerary-hotels.controller';

import { MediaModule } from '../media/media.module';
import { UsersModule } from '../users/users.module';
import { ReferenceModule } from '../reference/reference.module';
import {
  ExchangeRate,
  ExchangeRateSchema,
} from './schemas/exchange-rate.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Itinerary.name, schema: ItinerarySchema },
      { name: ExchangeRate.name, schema: ExchangeRateSchema },
    ]),
    FlightsModule,
    HotelsModule,
    MediaModule,
    UsersModule,
    ReferenceModule,
  ],
  controllers: [
    ItinerariesController,
    ItineraryDaysController,
    ItineraryActivitiesController,
    ItineraryBudgetsController,
    ItineraryTransportController,
    ItineraryBudgetSummaryController,
    PublicItineraryBudgetSummaryController,
    ItineraryFlightsController,
    ItineraryHotelsController,
  ],
  providers: [
    ItinerariesService,
    ExchangeRatesService,
  ],
  exports: [ItinerariesService],
})
export class ItinerariesModule {}