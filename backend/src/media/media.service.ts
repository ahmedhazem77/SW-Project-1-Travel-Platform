import {
  BadRequestException,
  Injectable,
  Logger,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { extname } from 'node:path';
import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import { MediaImageDto } from './dto/stored-image.dto';
import { detectImageKind } from './image-signature';
import {
  ALLOWED_IMAGES,
  IMAGE_MAX_BYTES,
  isUploadableImageKind,
  MAX_FILES_PER_REQUEST,
  MEDIA_URL_PREFIX,
} from './media.constants';
import type { UploadableImageKind } from './media.constants';
import { MediaAsset } from './schemas/media-asset.schema';
import { StorageService } from './storage/storage.service';

/**
 * Shared GEN-08 image validation + storage. Other modules import MediaModule and
 * call saveImages()/deleteImage(); they never touch the file system themselves.
 * Every stored file also gets a media_assets record (see MediaLookupService).
 */
@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private readonly storage: StorageService,
    @InjectModel(MediaAsset.name) private readonly assets: Model<MediaAsset>,
  ) {}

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
    if (files.length > MAX_FILES_PER_REQUEST) {
      throw new BadRequestException(`At most ${MAX_FILES_PER_REQUEST} images per upload`);
    }
    for (const file of files) {
      const name = file.originalname;
      if (file.size > IMAGE_MAX_BYTES || file.buffer.length > IMAGE_MAX_BYTES) {
        throw new PayloadTooLargeException(
          `"${name}" is larger than ${IMAGE_MAX_BYTES / (1024 * 1024)} MB`,
        );
      }
      const kind = detectImageKind(file.buffer);
      const allowed = isUploadableImageKind(kind) ? ALLOWED_IMAGES[kind] : undefined;
      const ext = extname(name).toLowerCase();
      if (!allowed || !allowed.extensions.includes(ext) || file.mimetype !== allowed.mime) {
        throw new UnsupportedMediaTypeException(
          `"${name}" is not a valid JPEG or PNG image (extension, MIME type and file content must match)`,
        );
      }
    }
  }

  /**
   * Validates all files, then saves them and creates one media_assets record per
   * file. All-or-nothing: if any file is invalid nothing is saved, and if a save
   * or the records fail, the files and records already written are removed.
   * `ownerId` is the uploader; without it, only an admin can resolve the records.
   */
  async saveImages(
    files: Express.Multer.File[] | undefined,
    ownerId?: Types.ObjectId | string,
  ): Promise<MediaImageDto[]> {
    this.validateImages(files);
    const owner = toOwnerId(ownerId);

    const saved: MediaImageDto[] = [];
    try {
      for (const file of files) {
        // validateImages has already checked every file is JPEG or PNG.
        const kind = detectImageKind(file.buffer) as UploadableImageKind;
        // Extension comes from the detected type, never from the client's file name.
        const filename = await this.storage.save(file.buffer, kind === 'jpeg' ? 'jpg' : kind);
        saved.push({
          id: new Types.ObjectId().toString(),
          url: `${MEDIA_URL_PREFIX}/${filename}`,
          filename,
          mimeType: ALLOWED_IMAGES[kind].mime,
          size: file.size,
          uploadedAt: new Date(),
        });
      }
      await this.assets.insertMany(
        saved.map(({ id, ...image }) => ({ _id: new Types.ObjectId(id), ownerId: owner, ...image })),
      );
      return saved;
    } catch (err) {
      const filenames = saved.map((s) => s.filename);
      await this.assets.deleteMany({ filename: { $in: filenames } }).catch(() => undefined);
      await this.deleteImages(filenames);
      throw err;
    }
  }

  /** Marks the record deleted (deletedAt), then removes the file. */
  async deleteImage(filename: string): Promise<void> {
    await this.assets.updateOne({ filename, deletedAt: null }, { $set: { deletedAt: new Date() } });
    await this.storage.delete(filename);
  }

  /**
   * Best-effort bulk delete (e.g. when a post is deleted): marks the records
   * deleted, then removes the files. Logs failures instead of throwing.
   */
  async deleteImages(filenames: string[]): Promise<void> {
    if (!filenames.length) return;
    try {
      await this.assets.updateMany(
        { filename: { $in: filenames }, deletedAt: null },
        { $set: { deletedAt: new Date() } },
      );
    } catch (err) {
      this.logger.warn(`Could not mark media records deleted: ${(err as Error).message}`);
    }
    const results = await Promise.allSettled(filenames.map((f) => this.storage.delete(f)));
    results.forEach((r, i) => {
      if (r.status === 'rejected') this.logger.warn(`Orphaned file left on disk: ${filenames[i]}`);
    });
  }

  open(filename: string) {
    return this.storage.open(filename);
  }
}

function toOwnerId(ownerId: Types.ObjectId | string | undefined): Types.ObjectId | undefined {
  if (ownerId === undefined) return undefined;
  if (ownerId instanceof Types.ObjectId) return ownerId;
  if (typeof ownerId === 'string' && /^[a-fd]{24}$/i.test(ownerId)) return new Types.ObjectId(ownerId);
  throw new BadRequestException('ownerId must be a 24-character hex ObjectId');
}
