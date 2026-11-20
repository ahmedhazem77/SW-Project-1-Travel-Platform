import { ApiProperty } from '@nestjs/swagger';

/**
 * What MediaService returns for each saved image. Callers embed this in their
 * own documents (blog post images; Member 5's activity images use url + uploadedAt).
 */
export class StoredImageDto {
  @ApiProperty({ example: '/api/media/3f1c2b9e-8d7a-4c1e-9b2f-0a1b2c3d4e5f.jpg' })
  url: string;

  @ApiProperty({ example: '3f1c2b9e-8d7a-4c1e-9b2f-0a1b2c3d4e5f.jpg' })
  filename: string;

  @ApiProperty({ example: 'image/jpeg', enum: ['image/jpeg', 'image/png', 'image/webp'] })
  mimeType: string;

  @ApiProperty({ example: 204800, description: 'Size in bytes' })
  size: number;

  @ApiProperty({ example: '2026-11-14T12:00:00.000Z' })
  uploadedAt: Date;
}

/** A saved image plus the id of its media_assets record (pass it to MediaLookupService). */
export class MediaImageDto extends StoredImageDto {
  @ApiProperty({ example: '6735f0c2a1b2c3d4e5f60701', description: 'Media asset id' })
  id: string;
}
