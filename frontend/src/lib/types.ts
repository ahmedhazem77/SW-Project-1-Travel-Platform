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