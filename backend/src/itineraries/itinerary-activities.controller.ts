
import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  Post,
  Req,
  UploadedFiles,
  UseGuards,
} from '@nestjs/common';

import {
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type { Request } from 'express';

import { ItinerariesService } from './itineraries.service';

import { AddActivityDto } from './dto/add-activity.dto';
import { UpdateActivityDto } from './dto/update-activity.dto';

import { ImageUpload } from '../media/media.decorators';

import { ItinerariesLocalTestGuard } from
  './guards/itineraries-local-test.guard';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
  };
};

@ApiTags('Itinerary Activities')
@Controller('itineraries/:id/days/:dayId/activities')
@UseGuards(ItinerariesLocalTestGuard)
export class ItineraryActivitiesController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Add an activity to an itinerary day',
  })
  addActivity(
    @Param('id') itineraryId: string,
    @Param('dayId') dayId: string,
    @Body() dto: AddActivityDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.addActivity(
      itineraryId,
      dayId,
      req.user.userId,
      dto,
    );
  }

  @Patch(':activityId')
  @ApiOperation({
    summary: 'Update an itinerary activity',
  })
  updateActivity(
    @Param('id') itineraryId: string,
    @Param('dayId') dayId: string,
    @Param('activityId') activityId: string,
    @Body() dto: UpdateActivityDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.updateActivity(
      itineraryId,
      dayId,
      activityId,
      req.user.userId,
      dto,
    );
  }

  @Delete(':activityId')
  @ApiOperation({
    summary: 'Delete an itinerary activity',
  })
  deleteActivity(
    @Param('id') itineraryId: string,
    @Param('dayId') dayId: string,
    @Param('activityId') activityId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.deleteActivity(
      itineraryId,
      dayId,
      activityId,
      req.user.userId,
    );
  }

  @Post(':activityId/images')
  @ImageUpload('images', 10)
  @ApiOperation({
    summary: 'Upload images to an itinerary activity',
    description:
      'Uploads JPEG, PNG or WebP images using the shared MediaModule. Maximum 5 MB per file.',
  })
  uploadImages(
    @Param('id') itineraryId: string,
    @Param('dayId') dayId: string,
    @Param('activityId') activityId: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.addActivityImages(
      itineraryId,
      dayId,
      activityId,
      req.user.userId,
      files,
    );
  }

  @Delete(':activityId/images/:imageId')
  @ApiOperation({
    summary: 'Remove an image from an activity',
  })
  deleteImage(
    @Param('id') itineraryId: string,
    @Param('dayId') dayId: string,
    @Param('activityId') activityId: string,
    @Param('imageId') imageId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itinerariesService.deleteActivityImage(
      itineraryId,
      dayId,
      activityId,
      imageId,
      req.user.userId,
    );
  }
}
