// Response shapes of Member 3's /hotels and /hotel-bookings endpoints and
// Member 6's reviews and reference data, as this frontend uses them.
// Money is integer minor units. Dates are YYYY-MM-DD strings (local to the hotel).

export type HotelBookingStatus = "pending" | "confirmed" | "expired" | "cancelled" | "completed";
export type BookingGroup = "upcoming" | "past" | "cancelled";
export type ReviewSort = "newest" | "highest" | "lowest";
export type SearchSort = "id" | "priceAsc" | "priceDesc" | "ratingAsc" | "ratingDesc";

export type Tier = { daysBefore: number; refundPercent: number };
export type Rating = { average: number | null; count: number };
export type Photo = { id: string; url: string };

export type Room = {
  id: string;
  hotelId: string;
  roomNumber: string;
  type: string;
  beds: number;
  occupancy: number;
  nightlyPrice: number;
  active: boolean;
  stayTotal?: number;
};

export type Hotel = {
  id: string;
  name: string;
  address: string;
  description: string;
  cityId: string;
  countryId: string;
  photos: Photo[];
  starClass: number;
  amenities: string[];
  timeZone: string;
  currency: string;
  active: boolean;
  checkInTime: string;
  checkOutTime: string;
  tiers: Tier[];
  policyVersion: number;
  rating?: Rating;
  rooms?: Room[];
  roomsTotal?: number;
};

export type SearchItem = {
  hotel: Hotel;
  rating: Rating;
  matchingNightlyPrice: number;
  currency: string;
  rooms: Room[];
};

export type SearchPage = {
  items: SearchItem[];
  total: number;
  page: number;
  limit: number;
  checkIn: string;
  checkOut: string;
};

export type RoomPage = { items: Room[]; total: number; page: number; limit: number };

export type Review = {
  id: string;
  hotelId: string;
  reviewer: { id: string; displayName: string | null; avatarUrl: string | null; memberSince: string | null };
  rating: number;
  comment: string;
  stayMonth: string;
  createdAt: string;
  editedAt: string | null;
  reply?: { text: string; repliedAt: string } | null;
};

export type Paginated<T> = { data: T[]; page: number; limit: number; total: number; totalPages: number };

export type RoomSnapshot = {
  roomId: string;
  roomNumber: string;
  type: string;
  beds: number;
  occupancy: number;
  nightlyPrice: number;
  adults: number;
  childrenAges: number[];
};

export type BookingTerms = {
  hotelName: string;
  address: string;
  timeZone: string;
  checkInTime: string;
  checkOutTime: string;
  tiers: Tier[];
  policyVersion: number;
  rooms: RoomSnapshot[];
};

export type CancellationQuote = {
  id: string;
  bookingId: string;
  daysRemaining: number;
  refundPercent: number;
  refundAmount: number;
  total: number;
  currency: string;
};

export type HotelBooking = {
  id: string;
  ownerId: string;
  hotelId: string;
  roomIds: string[];
  checkIn: string;
  checkOut: string;
  guestCount: number;
  total: number;
  currency: string;
  status: HotelBookingStatus;
  terms: BookingTerms;
  createdAt: string;
  holdExpiresAt: string;
  reference?: string;
  cancellation?: CancellationQuote;
};

export type BookingRefund = {
  id: string;
  status: "PENDING" | "REFUNDED" | "FAILED";
  reason: "CANCELLATION" | "LATE_PAYMENT";
  amountMinor: number;
  currency: string;
};

export type HotelBookingDetail = HotelBooking & { refunds: BookingRefund[] };

export type GroupedBookings = {
  groups: Record<BookingGroup, HotelBooking[]>;
  total: number;
  page: number;
  limit: number;
  groupCounts: Record<BookingGroup, number>;
};

export type Place = { kind: "city" | "country"; id: string; name: string; detail: string };
