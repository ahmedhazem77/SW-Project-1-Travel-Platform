
import {
  BadRequestException,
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
  ApiConsumes,
  ApiBody,
  ApiTags,
} from '@nestjs/swagger';

import type { Request } from 'express';

import { ItinerariesService } from './itineraries.service';

import { AddActivityDto } from './dto/add-activity.dto';
import { UpdateActivityDto } from './dto/update-activity.dto';

import { ImageUpload } from '../media/media.decorators';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ApiItineraryOperation } from './itinerary-swagger.decorator';
import { ItineraryResponseDto } from './dto/itinerary-response.dto';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
  };
};

@ApiTags('Itinerary Activities')
@Controller('itineraries/:id/days/:dayId/activities')
@UseGuards(JwtAuthGuard)
export class ItineraryActivitiesController {
  constructor(
    private readonly itinerariesService: ItinerariesService,
  ) {}

  @Post()
  @ApiItineraryOperation({
    requirement: 'ITN-10',
    summary: 'Add an activity to an itinerary day',
    description:
      'Adds an activity with optional validated time and cost to an owned itinerary day.',
    request: AddActivityDto,
    response: ItineraryResponseDto,
    successStatus: 201,
    params: ['id', 'dayId'],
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
  @ApiItineraryOperation({
    requirement: 'ITN-10',
    summary: 'Update an itinerary activity',
    description: 'Updates an activity belonging to the authenticated owner.',
    request: UpdateActivityDto,
    response: ItineraryResponseDto,
    params: ['id', 'dayId', 'activityId'],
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
  @ApiItineraryOperation({
    requirement: 'ITN-10',
    summary: 'Delete an itinerary activity',
    description: 'Deletes an activity belonging to the authenticated owner.',
    response: ItineraryResponseDto,
    params: ['id', 'dayId', 'activityId'],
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
  @ImageUpload('images', 5)
  @ApiItineraryOperation({
    requirement: 'ITN-12, GEN-08',
    summary: 'Upload activity images',
    description:
      'Upload JPG or PNG images for an itinerary activity. ' +
      'Maximum 5 images per activity and 5 MB per image.',
    response: ItineraryResponseDto,
    successStatus: 201,
    params: ['id', 'dayId', 'activityId'],
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        images: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  uploadImages(
    @Param('id') itineraryId: string,
    @Param('dayId') dayId: string,
    @Param('activityId') activityId: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: AuthenticatedRequest,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException(
        'At least one image must be uploaded',
      );
    }

    if (files.length > 5) {
      throw new BadRequestException(
        'Maximum 5 images per upload',
      );
    }

    const allowedMimeTypes = [
      'image/jpeg',
      'image/png',
    ];

    for (const file of files) {
      if (!allowedMimeTypes.includes(file.mimetype)) {
        throw new BadRequestException(
          'Only JPG and PNG images are allowed',
        );
      }

      if (file.size > 5 * 1024 * 1024) {
        throw new BadRequestException(
          'Each image must not exceed 5 MB',
        );
      }
    }

    return this.itinerariesService.addActivityImages(
      itineraryId,
      dayId,
      activityId,
      req.user.userId,
      files,
    );
  }

  @Delete(':activityId/images/:imageId')
  @ApiItineraryOperation({
    requirement: 'ITN-12',
    summary: 'Remove an activity image',
    description: 'Removes one image from an owned activity.',
    response: ItineraryResponseDto,
    params: ['id', 'dayId', 'activityId', 'imageId'],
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
