import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { Types } from 'mongoose';
import { ACCESS_COOKIE } from '../auth/cookie.util';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AppValidationPipe } from '../common/validation.pipe';
import {
  CreateFavoriteDto,
  FavoritePageDto,
  FavoriteResponseDto,
  ListFavoritesQueryDto,
} from './dto/favorite.dto';
import { FavoritesService } from './favorites.service';

type AuthenticatedRequest = Request & { user: { userId: string } };

@ApiTags('Favorites')
@ApiCookieAuth(ACCESS_COOKIE)
@ApiUnauthorizedResponse({ description: 'Authentication required' })
@Controller('favorites')
@UseGuards(JwtAuthGuard)
@UsePipes(AppValidationPipe)
export class FavoritesController {
  constructor(private readonly favorites: FavoritesService) {}

  @Post()
  @ApiOperation({
    summary:
      'BON-02: Save a hotel or public itinerary (idempotent, returns the existing favourite on repeat)',
  })
  @ApiOkResponse({ type: FavoriteResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid type or target id' })
  @ApiNotFoundResponse({ description: 'Hotel or public itinerary not found' })
  @HttpCode(HttpStatus.OK)
  add(@Req() req: AuthenticatedRequest, @Body() dto: CreateFavoriteDto) {
    return this.favorites.add(req.user.userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'BON-02: List my favourites, optionally by type (10 per page)' })
  @ApiOkResponse({ type: FavoritePageDto })
  @ApiBadRequestResponse({ description: 'Invalid type, page or limit' })
  list(@Req() req: AuthenticatedRequest, @Query() q: ListFavoritesQueryDto) {
    return this.favorites.list(req.user.userId, q);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'BON-02: Remove one of my favourites' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'Favourite not found or not yours' })
  remove(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseObjectIdPipe) id: Types.ObjectId,
  ) {
    return this.favorites.remove(req.user.userId, id.toString());
  }
}
