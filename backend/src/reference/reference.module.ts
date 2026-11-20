import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CurrencyService } from './currency.service';
import { ReferenceController } from './reference.controller';
import { ReferenceService } from './reference.service';
import { Attraction, AttractionSchema } from './schemas/attraction.schema';
import { City, CitySchema } from './schemas/city.schema';
import { Country, CountrySchema } from './schemas/country.schema';

/**
 * Reference data (countries, cities, attractions): read endpoints and the
 * currency helper. Registers the 'Country', 'City' and 'Attraction' models, so
 * Member 5's refs can populate. Exports CurrencyService and the models.
 * Airports are Member 2's (they import the Airport schema from ./schemas).
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Country.name, schema: CountrySchema },
      { name: City.name, schema: CitySchema },
      { name: Attraction.name, schema: AttractionSchema },
    ]),
  ],
  controllers: [ReferenceController],
  providers: [ReferenceService, CurrencyService],
  exports: [CurrencyService, MongooseModule],
})
export class ReferenceModule {}
