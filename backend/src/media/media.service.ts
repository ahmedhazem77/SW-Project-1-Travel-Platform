import {
  BadRequestException,
  Injectable,
  Logger,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { extname } from 'node:path';
import { StoredImageDto } from './dto/stored-image.dto';
import { detectImageKind } from './image-signature';
import { ALLOWED_IMAGES, IMAGE_MAX_BYTES, MEDIA_URL_PREFIX } from './media.constants';
import { StorageService } from './storage/storage.service';

/**
 * Shared GEN-08 image validation + storage. Other modules import MediaModule and
 * call saveImages()/deleteImage(); they never touch the file system themselves.
 */
@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(private readonly storage: StorageService) {}

  /**
   * Checks every file. Throws on the first bad file, before anything is saved.
   *  - 400 no files
   *  - 413 file larger than IMAGE_MAX_BYTES (multer also stops oversized uploads early)
   *  - 415 extension, declared MIME type, or real content (magic bytes) not an allowed image,
   *        or the three don't agree with each other
   */
  validateImages(files: Express.Multer.File[] | undefined): asserts files is Express.Multer.File[] {
    if (!files?.length) {
      throw new BadRequestException('At least one image file is required');
    }
    for (const file of files) {
      const name = file.originalname;
      if (file.size > IMAGE_MAX_BYTES || file.buffer.length > IMAGE_MAX_BYTES) {
        throw new PayloadTooLargeException(
          `"${name}" is larger than ${IMAGE_MAX_BYTES / (1024 * 1024)} MB`,
        );
      }
      const kind = detectImageKind(file.buffer);
      const allowed = kind ? ALLOWED_IMAGES[kind] : undefined;
      const ext = extname(name).toLowerCase();
      if (!allowed || !allowed.extensions.includes(ext) || file.mimetype !== allowed.mime) {
        throw new UnsupportedMediaTypeException(
          `"${name}" is not a valid JPEG, PNG or WebP image (extension, MIME type and file content must match)`,
        );
      }
    }
  }

  /**
   * Validates all files, then saves them. All-or-nothing: if any file is invalid
   * nothing is saved, and if a save fails the files already written are removed.
   */
  async saveImages(files: Express.Multer.File[] | undefined): Promise<StoredImageDto[]> {
    this.validateImages(files);

    const saved: StoredImageDto[] = [];
    try {
      for (const file of files) {
        const kind = detectImageKind(file.buffer)!;
        // Extension comes from the detected type, never from the client's file name.
        const filename = await this.storage.save(file.buffer, kind === 'jpeg' ? 'jpg' : kind);
        saved.push({
          url: `${MEDIA_URL_PREFIX}/${filename}`,
          filename,
          mimeType: ALLOWED_IMAGES[kind].mime,
          size: file.size,
          uploadedAt: new Date(),
        });
      }
      return saved;
    } catch (err) {
      await this.deleteImages(saved.map((s) => s.filename));
      throw err;
    }
  }

  async deleteImage(filename: string): Promise<void> {
    await this.storage.delete(filename);
  }

  /** Best-effort bulk delete (e.g. when a post is deleted). Logs failures instead of throwing. */
  async deleteImages(filenames: string[]): Promise<void> {
    const results = await Promise.allSettled(filenames.map((f) => this.storage.delete(f)));
    results.forEach((r, i) => {
      if (r.status === 'rejected') this.logger.warn(`Orphaned file left on disk: ${filenames[i]}`);
    });
  }

  open(filename: string) {
    return this.storage.open(filename);
  }
}
