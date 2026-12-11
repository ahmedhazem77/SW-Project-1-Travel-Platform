export const CURRENCY = process.env.NEXT_PUBLIC_PLATFORM_CURRENCY || "USD";

export interface Tier {
  daysBefore: number;
  refundPercent: number;
}

export interface Hotel {
  id: string;
  name: string;
  address: string;
  description: string;
  starClass: number;
  amenities: string[];
  photos: { id: string; url: string }[];
  timeZone: string;
  currency: string;
  active: boolean;
  checkInTime: string;
  checkOutTime: string;
  tiers: Tier[];
}

export interface Room {
  id: string;
  roomNumber: string;
  type: string;
  beds: number;
  occupancy: number;
  nightlyPrice: number;
  active: boolean;
}

export interface Range {
  id: string;
  roomId: string;
  kind?: "bookable" | "blocked";
  start?: string;
  end?: string;
  removed?: boolean;
}

export interface Cell {
  roomId: string;
  localDate: string;
  state: "available" | "booked" | "held" | "blocked";
  bookingId?: string;
  reference?: string;
}

export interface Reservation {
  id: string;
  reference: string;
  guestName: string;
  roomIds: string[];
  checkIn: string;
  checkOut: string;
  guestCount: number;
  total: number;
  currency: string;
  status: string;
}
