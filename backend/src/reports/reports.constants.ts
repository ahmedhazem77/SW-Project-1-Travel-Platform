/** Content that can be reported (GEN-09). */
export enum ReportTargetType {
  POST = 'post',
  COMMENT = 'comment',
  /** Hotel reviews (HTL-23). */
  REVIEW = 'review',
  /** Public itineraries (GEN-09). */
  ITINERARY = 'itinerary',
}

export enum ReportReason {
  SPAM = 'spam',
  HARASSMENT = 'harassment',
  HATE_SPEECH = 'hate_speech',
  INAPPROPRIATE = 'inappropriate',
  MISINFORMATION = 'misinformation',
  /** Requires a description. */
  OTHER = 'other',
}

export enum ReportStatus {
  PENDING = 'pending',
  /** An admin decided no action was needed. */
  DISMISSED = 'dismissed',
  /** An admin hid or deleted the content. */
  ACTION_TAKEN = 'action_taken',
  /** Closed automatically because the content no longer exists (see closeReason). */
  CLOSED = 'closed',
}

/** What an admin can do with a report (GEN-10). */
export enum ModerationAction {
  DISMISS = 'dismiss',
  HIDE = 'hide',
  DELETE = 'delete',
}

/** Why a report was closed automatically (status = closed). */
export enum ReportCloseReason {
  CONTENT_DELETED_BY_AUTHOR = 'content_deleted_by_author',
  PARENT_POST_DELETED = 'parent_post_deleted',
}

/** Limits agreed with the team (the project PDF sets no values). */
export const REPORT_DESCRIPTION_MAX = 500;
export const RESOLUTION_NOTE_MAX = 500;
export const SNAPSHOT_EXCERPT_LENGTH = 200;

/** In-app notification types sent by moderation (delivered by Member 4's service). */
export enum ModerationNotificationType {
  CONTENT_HIDDEN = 'content_hidden',
  CONTENT_RESTORED = 'content_restored',
  CONTENT_DELETED = 'content_deleted',
  REPORT_RESOLVED = 'report_resolved',
}
