/** GEN-08 image upload rules: JPG and PNG only, 5 MB per file. */
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB per file

export type ImageKind = 'jpeg' | 'png';

/** Allowed image kinds: the MIME type and file extensions that must agree with the file's real bytes. */
export const ALLOWED_IMAGES: Record<ImageKind, { mime: string; extensions: string[] }> = {
  jpeg: { mime: 'image/jpeg', extensions: ['.jpg', '.jpeg'] },
  png: { mime: 'image/png', extensions: ['.png'] },
};

/** Default upper bound on files in one multipart request (the blog's per-post cap is 5, in src/blog/blog.constants.ts). */
export const MAX_FILES_PER_REQUEST = 10;

/** Public URL prefix under the global /api prefix; served by MediaController. */
export const MEDIA_URL_PREFIX = '/api/media';

/** Name of the env var for the local upload folder (relative to the backend folder). */
export const UPLOADS_DIR_ENV = 'UPLOADS_DIR';
export const DEFAULT_UPLOADS_DIR = 'uploads';
