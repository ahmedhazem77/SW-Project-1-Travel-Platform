import {
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFiles,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Auth } from '../common/auth-placeholders';
import { StoredImageDto } from './dto/stored-image.dto';
import { ImageUpload } from './media.decorators';
import { MediaService } from './media.service';

const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

@ApiTags('Media')
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  /**
   * TEMP test endpoint so GEN-08 validation can be tried in Swagger before the
   * blog upload endpoint (POST /posts/:id/images) exists. Files uploaded here are
   * not linked to any post. Remove it (or keep it) as decided in Phase 3.
   */
  @Post('test-upload')
  @HttpCode(201)
  @Auth()
  @ImageUpload('images')
  @ApiOperation({
    summary: 'GEN-08: TEMP test of shared image validation and storage',
    description:
      'Temporary endpoint for testing uploads before blog posts exist. Saves the images and returns their URLs.',
  })
  @ApiCreatedResponse({ type: [StoredImageDto] })
  upload(@UploadedFiles() files: Express.Multer.File[]): Promise<StoredImageDto[]> {
    return this.media.saveImages(files);
  }

  @Get(':filename')
  @ApiOperation({ summary: 'GEN-08: Download an uploaded image (public)' })
  @ApiParam({ name: 'filename', example: '3f1c2b9e-8d7a-4c1e-9b2f-0a1b2c3d4e5f.jpg' })
  @ApiProduces('image/jpeg', 'image/png', 'image/webp')
  @ApiOkResponse({ description: 'The image bytes' })
  @ApiNotFoundResponse({ description: 'No such image' })
  async download(
    @Param('filename') filename: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.media.open(filename);
    if (!file) throw new NotFoundException('Image not found');
    const ext = filename.split('.').pop()!;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return new StreamableFile(file.stream, {
      type: CONTENT_TYPES[ext],
      length: file.size,
    });
  }
}
