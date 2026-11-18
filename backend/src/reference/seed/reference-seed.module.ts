import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Airport, AirportSchema } from '../schemas/airport.schema';
import { Attraction, AttractionSchema } from '../schemas/attraction.schema';
import { City, CitySchema } from '../schemas/city.schema';
import { Country, CountrySchema } from '../schemas/country.schema';
import { ReferenceSeedService } from './reference-seed.service';

/** Seed logic only; the database connection comes from the importing module. */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Country.name, schema: CountrySchema },
      { name: City.name, schema: CitySchema },
      { name: Airport.name, schema: AirportSchema },
      { name: Attraction.name, schema: AttractionSchema },
    ]),
  ],
  providers: [ReferenceSeedService],
  exports: [ReferenceSeedService],
})
export class ReferenceSeedModule {}
