import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { createReadStream, ReadStream } from 'node:fs';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { DEFAULT_UPLOADS_DIR, UPLOADS_DIR_ENV } from '../media.constants';

/**
 * Stored file names are always "<uuid>.<ext>", so no user input ever reaches a path.
 * webp matches only files stored before uploads became JPEG/PNG only.
 */
export const STORED_FILENAME_PATTERN = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

/**
 * Where uploaded files live. Abstract class = DI token: MediaModule binds it to
 * LocalStorageService today; a cloud implementation (S3, Cloudinary, ...) can be
 * swapped in later without changing MediaService or any caller.
 */
export abstract class StorageService {
  /** Saves the bytes under a new random name and returns that name. */
  abstract save(buffer: Buffer, extension: string): Promise<string>;
  /** Deletes the file. Missing files are ignored (delete is idempotent). */
  abstract delete(filename: string): Promise<void>;
  /** Opens the file for streaming, or returns null if it doesn't exist. */
  abstract open(filename: string): Promise<{ stream: ReadStream; size: number } | null>;
}

@Injectable()
export class LocalStorageService extends StorageService {
  private readonly logger = new Logger(LocalStorageService.name);
  private readonly dir: string;

  constructor(config: ConfigService) {
    super();
    this.dir = resolve(config.get<string>(UPLOADS_DIR_ENV) ?? DEFAULT_UPLOADS_DIR);
  }

  async save(buffer: Buffer, extension: string): Promise<string> {
    await mkdir(this.dir, { recursive: true });
    const filename = `${randomUUID()}.${extension}`;
    // 'wx' fails instead of overwriting if the name somehow already exists.
    await writeFile(join(this.dir, filename), buffer, { flag: 'wx' });
    return filename;
  }

  async delete(filename: string): Promise<void> {
    if (!STORED_FILENAME_PATTERN.test(filename)) return;
    try {
      await unlink(join(this.dir, filename));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.error(`Could not delete ${filename}: ${(err as Error).message}`);
        throw err;
      }
    }
  }

  async open(filename: string): Promise<{ stream: ReadStream; size: number } | null> {
    if (!STORED_FILENAME_PATTERN.test(filename)) return null;
    const path = join(this.dir, filename);
    try {
      const info = await stat(path);
      if (!info.isFile()) return null;
      return { stream: createReadStream(path), size: info.size };
    } catch {
      return null;
    }
  }
}
