import { applyDecorators, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiPayloadTooLargeResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { IMAGE_MAX_BYTES, MAX_FILES_PER_REQUEST } from './media.constants';

/**
 * Put on any upload endpoint, then read the files with `@UploadedFiles()` and
 * pass them to `MediaService.saveImages()`.
 *
 *  - Files are kept in memory (max 5 MB each) so their bytes can be checked
 *    before anything touches the disk.
 *  - Multer stops a file over the size limit with 413, and more than
 *    `maxCount` files with 400.
 *  - Swagger shows a multipart form with a multi-file picker.
 */
export function ImageUpload(field = 'images', maxCount = MAX_FILES_PER_REQUEST) {
  return applyDecorators(
    UseInterceptors(
      FilesInterceptor(field, maxCount, {
        storage: memoryStorage(),
        limits: { fileSize: IMAGE_MAX_BYTES, files: maxCount },
      }),
    ),
    ApiConsumes('multipart/form-data'),
    ApiBody({
      schema: {
        type: 'object',
        required: [field],
        properties: {
          [field]: {
            type: 'array',
            items: { type: 'string', format: 'binary' },
            description: `JPEG, PNG or WebP, max 5 MB each, up to ${maxCount} files`,
          },
        },
      },
    }),
    ApiBadRequestResponse({ description: 'No file sent, or too many files' }),
    ApiPayloadTooLargeResponse({ description: 'A file is larger than 5 MB' }),
    ApiUnsupportedMediaTypeResponse({ description: 'A file is not a real JPEG/PNG/WebP image' }),
  );
}
