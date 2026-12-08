import {
  Controller,
  Get,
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
import { Auth, CurrentUser } from '../common/auth-placeholders';
import type { AuthUser } from '../common/auth-placeholders';
import { MediaImageDto } from './dto/stored-image.dto';
import { ImageUpload } from './media.decorators';
import { MediaService } from './media.service';

/** POST /media/images accepts up to this many files per request. */
export const MEDIA_UPLOAD_MAX_FILES = 5;

/** Served types. webp stays so images uploaded before the JPEG/PNG-only rule still load. */
const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

@ApiTags('Media')
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('images')
  @Auth()
  @ImageUpload('images', MEDIA_UPLOAD_MAX_FILES)
  @ApiOperation({
    summary: 'GEN-08: Upload images (any logged-in user)',
    description:
      'Validates and stores up to 5 JPEG/PNG images (max 5 MB each, checked by file content) and ' +
      'records the caller as their owner. Use the returned ids where another module asks for uploaded ' +
      "images (e.g. hotel photos); they resolve only for their owner or an admin.",
  })
  @ApiCreatedResponse({ type: MediaImageDto, isArray: true, description: 'The stored images, in upload order' })
  upload(
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<MediaImageDto[]> {
    return this.media.saveImages(files, user.id);
  }

  @Get(':filename')
  @ApiOperation({
    summary: 'GEN-08: Download an uploaded image (public)',
    description: 'New uploads are JPEG or PNG. WebP is still served for images stored before that rule.',
  })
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
