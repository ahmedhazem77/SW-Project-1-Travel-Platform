import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Airport, AirportSchema } from '../schemas/airport.schema';
import { ReferenceSeedService } from './reference-seed.service';

/** Seed logic only; the database connection comes from the importing module. */
@Module({
  imports: [MongooseModule.forFeature([{ name: Airport.name, schema: AirportSchema }])],
  providers: [ReferenceSeedService],
  exports: [ReferenceSeedService],
})
export class ReferenceSeedModule {}
