export type ItineraryVisibility = "private" | "public";

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: Pagination;
}

export interface ItineraryAuthor {
  id: string;
  name: string;
}

export interface CreateItineraryInput {
  title: string;
  startDate: string;
  countryIds: string[];
  visibility?: ItineraryVisibility;
}

export type UpdateItineraryInput = Partial<CreateItineraryInput>;

export interface ItineraryDay {
  _id: string;
  order: number;
  cityId: string;
  date?: string;
  notes: string;
  activities: Record<string, unknown>[];
  budgets: Record<string, unknown>[];
}

export interface Itinerary {
  _id: string;
  ownerId: string;
  clonedFromId?: string | null;
  originalOwnerId?: string | null;
  title: string;
  countryIds: string[];
  startDate: string;
  visibility: ItineraryVisibility;
  days: ItineraryDay[];
  transportCosts: Record<string, unknown>[];
  linkedBookings?: LinkedBooking[];
  author?: ItineraryAuthor;
}

export interface PublicItinerarySummary {
  _id: string;
  author: ItineraryAuthor;
  title: string;
  countryIds: string[];
  cityIds?: string[];
  startDate: string;
  visibility: ItineraryVisibility;
  dayCount: number;
  createdAt: string;
}

export interface PublicItineraryFilters {
  search?: string;
  countryId?: string;
  cityId?: string;
  minDays?: number;
  maxDays?: number;
  page?: number;
  limit?: number;
}

export type ItineraryListResponse =
  PaginatedResponse<Itinerary>;

export type PublicItinerarySearchResponse =
  PaginatedResponse<PublicItinerarySummary>;

export interface LinkedBooking {
  _id: string;
  kind: "flight" | "hotel";
  bookingId: string;
  dayId: string;
  label: string;
  reference?: string;
  amountMinor: number;
  currency: string;
}
