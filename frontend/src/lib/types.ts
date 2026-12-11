export type Role =
  | "traveler"
  | "hotel_moderator"
  | "airline_moderator"
  | "admin";

export type UserStatus = "active" | "suspended" | "deactivated";

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: UserStatus;
  phone?: string;
  preferredCurrency: string;
  mustChangePassword: boolean;
  emailVerified?: boolean;
}

export interface AdminAccount {
  _id: string;
  name: string;
  email: string;
  role: Role;
  status: UserStatus;
  createdAt: string;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AuditLogEntry {
  _id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
  timestamp: string;
}

export interface AdminBooking {
  id: string;
  type: "flight" | "hotel";
  userId: string;
  userName?: string | null;
  userEmail?: string | null;
  bookingReference: string | null;
  status: string;
  amountMinor: number;
  currency: string;
  createdAt: string;
  providers?: { id: string; name: string | null }[];
  travelStart?: string | null;
  travelEnd?: string | null;
}

export interface ItemsPage<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AdminReport {
  id: string;
  targetType: "post" | "comment" | "review" | "itinerary";
  targetId: string;
  reason: string;
  description: string | null;
  snapshot: { authorId: string; title: string | null; excerpt: string };
  reporter?: { id?: string; name?: string };
  status: string;
  action: string | null;
  closeReason: string | null;
  resolvedAt: string | null;
  resolvedBy?: string | null;
  resolutionNote?: string | null;
  createdAt: string;
  updatedAt: string;
}