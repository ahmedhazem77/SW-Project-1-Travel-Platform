import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Favourite, FavouriteSchema } from './favourite.schema';
import { FavouritesController } from './favourites.controller';
import { FavouritesService } from './favourites.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: Favourite.name, schema: FavouriteSchema }])],
  controllers: [FavouritesController],
  providers: [FavouritesService],
})
export class FavouritesModule {}
