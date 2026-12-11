import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthUser } from '../auth/auth.types';
import { ACCESS_COOKIE } from '../auth/cookie.util';
import { FavouriteType } from './favourite.schema';
import { FavouritesService } from './favourites.service';

@ApiTags('favourites')
@ApiCookieAuth(ACCESS_COOKIE)
@ApiResponse({ status: 401, description: 'Not signed in' })
@UseGuards(JwtAuthGuard)
@Controller('favourites')
export class FavouritesController {
  constructor(private readonly favourites: FavouritesService) {}

  @Get()
  @ApiOperation({ summary: 'List my favourite hotels and public itineraries (BON-02)' })
  @ApiQuery({ name: 'type', enum: FavouriteType, required: false })
  list(
    @CurrentUser() user: AuthUser,
    @Query('type', new ParseEnumPipe(FavouriteType, { optional: true })) type?: FavouriteType,
  ) {
    return this.favourites.list(user.userId, type);
  }

  @Get('ids')
  @ApiOperation({ summary: 'Ids of everything I saved, to mark hearts in lists' })
  ids(@CurrentUser() user: AuthUser) {
    return this.favourites.ids(user.userId);
  }

  @Put(':type/:id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Save a hotel or public itinerary (saving twice is harmless)' })
  @ApiResponse({ status: 404, description: 'Hotel not found or itinerary not public' })
  save(
    @CurrentUser() user: AuthUser,
    @Param('type', new ParseEnumPipe(FavouriteType)) type: FavouriteType,
    @Param('id') id: string,
  ) {
    return this.favourites.save(user.userId, type, id);
  }

  @Delete(':type/:id')
  @ApiOperation({ summary: 'Remove a favourite' })
  remove(
    @CurrentUser() user: AuthUser,
    @Param('type', new ParseEnumPipe(FavouriteType)) type: FavouriteType,
    @Param('id') id: string,
  ) {
    return this.favourites.remove(user.userId, type, id);
  }
}
