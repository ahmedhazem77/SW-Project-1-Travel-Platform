import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiCookieAuth,
} from '@nestjs/swagger';
import { ACCESS_COOKIE } from '../auth/cookie.util';
import { RoomsService } from './rooms.service';
import { CreateRoomDto, UpdateRoomDto, AvailabilityDto } from './dto/room.dto';
import {
  AvailableRoomsDto,
  RoomDatesDto,
} from '../hotels/dto/hotel-search.dto';
import {
  RoomResponseDto,
  AvailableRoomsPageDto,
  CalendarCellDto,
  AvailabilityResponseDto,
} from '../hotels/dto/hotel-response.dto';
import {
  CurrentHotelActor,
  HotelAccessGuard,
} from '../hotels/hotel-access.guard';
import type { Actor } from '../hotels/hotel-dependencies';
import {
  HotelApiErrors,
  hotelValidation,
  objectId,
  hotelIdentityDescription,
} from '../hotels/hotel-api';
import { invalid } from '../hotels/hotel-rules';
@ApiTags('Rooms and availability')
@HotelApiErrors()
@UsePipes(hotelValidation)
@Controller('hotels/:id')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}
  @Get('rooms/available')
  @ApiOperation({ summary: 'HTL-15: Public full-stay room availability' })
  @ApiOkResponse({ type: AvailableRoomsPageDto })
  available(@Param('id') id: string, @Query() q: AvailableRoomsDto) {
    return this.rooms.availablePage(objectId(id), q);
  }
  @Post('rooms')
  @UseGuards(HotelAccessGuard)
  @ApiCookieAuth(ACCESS_COOKIE)
  @ApiOperation({
    summary: 'HTL-03: Add an individual room',
    description: hotelIdentityDescription,
  })
  @ApiCreatedResponse({ type: RoomResponseDto })
  create(
    @CurrentHotelActor() actor: Actor,
    @Param('id') id: string,
    @Body() input: CreateRoomDto,
  ) {
    return this.rooms.create(actor, objectId(id), input);
  }
  @Patch('rooms/:roomId')
  @UseGuards(HotelAccessGuard)
  @ApiCookieAuth(ACCESS_COOKIE)
  @ApiOperation({
    summary: 'HTL-05, HTL-06: Edit or deactivate a room',
    description: hotelIdentityDescription,
  })
  @ApiOkResponse({ type: RoomResponseDto })
  update(
    @CurrentHotelActor() actor: Actor,
    @Param('id') id: string,
    @Param('roomId') roomId: string,
    @Body() input: UpdateRoomDto,
  ) {
    return this.rooms.update(actor, objectId(id), objectId(roomId), input);
  }
  @Delete('rooms/:roomId')
  @HttpCode(204)
  @UseGuards(HotelAccessGuard)
  @ApiCookieAuth(ACCESS_COOKIE)
  @ApiOperation({
    summary: 'HTL-06: Delete a never-reserved room',
    description: hotelIdentityDescription,
  })
  @ApiNoContentResponse()
  remove(
    @CurrentHotelActor() actor: Actor,
    @Param('id') id: string,
    @Param('roomId') roomId: string,
  ) {
    return this.rooms.remove(actor, objectId(id), objectId(roomId));
  }
  @Post('rooms/:roomId/availability')
  @UseGuards(HotelAccessGuard)
  @ApiCookieAuth(ACCESS_COOKIE)
  @ApiOperation({
    summary: 'HTL-04, HTL-06: Add bookable or blocked dates',
    description: hotelIdentityDescription,
  })
  @ApiCreatedResponse({ type: AvailabilityResponseDto })
  addRange(
    @CurrentHotelActor() actor: Actor,
    @Param('id') id: string,
    @Param('roomId') roomId: string,
    @Body() input: AvailabilityDto,
  ) {
    if (input.rangeId || input.remove)
      invalid('POST creates a new range; use PATCH to edit or remove');
    return this.rooms.setRange(actor, objectId(id), objectId(roomId), input);
  }
  @Patch('rooms/:roomId/availability')
  @UseGuards(HotelAccessGuard)
  @ApiCookieAuth(ACCESS_COOKIE)
  @ApiOperation({
    summary: 'HTL-05, HTL-06: Replace or remove a protected date range',
    description: hotelIdentityDescription,
  })
  @ApiOkResponse({ type: AvailabilityResponseDto })
  editRange(
    @CurrentHotelActor() actor: Actor,
    @Param('id') id: string,
    @Param('roomId') roomId: string,
    @Body() input: AvailabilityDto,
  ) {
    if (!input.rangeId) invalid('PATCH requires rangeId');
    return this.rooms.setRange(actor, objectId(id), objectId(roomId), input);
  }
  @Get('rooms/:roomId/availability')
  @UseGuards(HotelAccessGuard)
  @ApiCookieAuth(ACCESS_COOKIE)
  @ApiOperation({
    summary: 'HTL-04, HTL-05: List editable room date ranges',
    description: hotelIdentityDescription,
  })
  @ApiOkResponse({ type: [AvailabilityResponseDto] })
  ranges(
    @CurrentHotelActor() actor: Actor,
    @Param('id') id: string,
    @Param('roomId') roomId: string,
  ) {
    return this.rooms.listRanges(actor, objectId(id), objectId(roomId));
  }
  @Get('availability')
  @UseGuards(HotelAccessGuard)
  @ApiCookieAuth(ACCESS_COOKIE)
  @ApiOperation({
    summary: 'HTL-08: Assigned moderator room calendar',
    description:
      'Range is capped at 366 nights; longer ranges return 400. ' +
      hotelIdentityDescription,
  })
  @ApiOkResponse({ type: [CalendarCellDto] })
  calendar(
    @CurrentHotelActor() actor: Actor,
    @Param('id') id: string,
    @Query() q: RoomDatesDto,
  ) {
    return this.rooms.calendar(actor, objectId(id), {
      start: q.checkIn,
      end: q.checkOut,
    });
  }
}
