/** GEN-08 image upload rules (agreed with the team; the project PDF sets no values). */
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB per file

/**
 * Image kinds detectImageKind recognises from a file's bytes. WebP is recognised
 * only so an upload can be refused with 415 and files stored before the
 * JPEG/PNG-only rule are still served; it can no longer be uploaded.
 */
export type ImageKind = 'jpeg' | 'png' | 'webp';

/** Kinds accepted for upload (project requirement: JPEG and PNG only). */
export type UploadableImageKind = Exclude<ImageKind, 'webp'>;

/** Allowed image kinds: the MIME type and file extensions that must agree with the file's real bytes. */
export const ALLOWED_IMAGES: Record<UploadableImageKind, { mime: string; extensions: string[] }> = {
  jpeg: { mime: 'image/jpeg', extensions: ['.jpg', '.jpeg'] },
  png: { mime: 'image/png', extensions: ['.png'] },
};

export function isUploadableImageKind(kind: ImageKind | null): kind is UploadableImageKind {
  return kind !== null && Object.hasOwn(ALLOWED_IMAGES, kind);
}

/** Default upper bound on files in one multipart request (GEN-08). */
export const MAX_FILES_PER_REQUEST = 5;

/** Public URL prefix under the global /api prefix; served by MediaController. */
export const MEDIA_URL_PREFIX = '/api/media';

/** Name of the env var for the local upload folder (relative to the backend folder). */
export const UPLOADS_DIR_ENV = 'UPLOADS_DIR';
export const DEFAULT_UPLOADS_DIR = 'uploads';
