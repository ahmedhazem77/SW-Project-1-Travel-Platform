export type Notification = {
  _id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  data?: Record<string, unknown>;
};

export type NotificationPage = {
  items: Notification[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/** The page a notification points to, from its payload; null when there is none. */
export function notificationHref(n: Notification): string | null {
  const { bookingId, bookingType, postId } = n.data ?? {};
  if (typeof bookingId === "string" && OBJECT_ID.test(bookingId)) {
    if (bookingType === "flight") return `/flights/bookings/${bookingId}`;
    if (bookingType === "hotel") return `/hotels/bookings/${bookingId}`;
  }
  if (typeof postId === "string" && OBJECT_ID.test(postId)) return `/blog/posts/${postId}`;
  return null;
}

// "2026-12-08T14:50:22Z" -> "5 min ago"
export function timeAgo(iso: string): string {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
}
