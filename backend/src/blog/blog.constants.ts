import { MAX_FILES_PER_REQUEST } from '../media/media.constants';

/** Blog limits agreed with the team (the project PDF does not set values). */
export const TITLE_MIN = 3;
export const TITLE_MAX = 150;
export const CONTENT_MIN = 1;
export const CONTENT_MAX = 20_000;

export const TAGS_MAX = 10;
export const TAG_MIN = 2;
export const TAG_MAX = 30;
/** Lowercase letters/digits, single hyphens between words: "road-trip", "egypt2026". */
export const TAG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Per-post image cap (BLG-10). */
export const IMAGES_PER_POST_MAX = MAX_FILES_PER_REQUEST;
export const EXCERPT_LENGTH = 200;
