// Report values from Member 6's backend (reports.constants.ts), GEN-09.

export type ReportTargetType = "post" | "comment" | "review" | "itinerary";

export type ReportReason =
  | "spam"
  | "harassment"
  | "hate_speech"
  | "inappropriate"
  | "misinformation"
  | "other";

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: "spam", label: "Spam or advertising" },
  { value: "harassment", label: "Harassment or bullying" },
  { value: "hate_speech", label: "Hate speech" },
  { value: "inappropriate", label: "Inappropriate content" },
  { value: "misinformation", label: "False or misleading information" },
  { value: "other", label: "Something else" },
];

/** Description limit; a description is required when the reason is "other". */
export const REPORT_DESCRIPTION_MAX = 500;

/** Who may report (admins act on content directly instead). */
export const REPORTER_ROLES = ["traveler", "hotel_moderator", "airline_moderator"] as const;

export const TARGET_NAMES: Record<ReportTargetType, string> = {
  post: "post",
  comment: "comment",
  review: "review",
  itinerary: "itinerary",
};
