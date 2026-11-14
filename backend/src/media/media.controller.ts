import { Controller, Get, NotFoundException, Param, Res, StreamableFile } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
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
