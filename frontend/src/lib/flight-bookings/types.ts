// Response shapes of Member 2's /flights and /flight-bookings endpoints, and
// Member 4's refund records, as this frontend uses them. Dates arrive as ISO
// strings. Money is in integer minor units (piastres, cents) plus a currency.

export type CabinClass = "economy" | "premium_economy" | "business" | "first";

export type PassengerType = "adult" | "child" | "infant";

export type FlightBookingStatus =
  | "pending_payment"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "expired";

export type BookingGroup = "upcoming" | "past" | "cancelled";

export type HoldStatus = "active" | "converted" | "expired" | "released";

export type CancellationTier = {
  daysBeforeDeparture: number;
  refundPercent: number;
};

// ---- GET /flights/:id (public)

export type Airport = {
  id: string;
  iataCode: string;
  name: string;
  city?: string;
  country?: string;
  timezone: string;
};

export type Cabin = {
  id: string;
  cabinClass: CabinClass;
  totalSeats: number;
  availableSeats: number;
  priceMinor: number;
  freeBags: number;
  maxBagKg: number;
};

export type Flight = {
  id: string;
  airline: { id: string; name: string; code: string; logoUrl?: string };
  flightNumber: string;
  origin: Airport;
  destination: Airport;
  departureUtc: string;
  arrivalUtc: string;
  departureLocal: string;
  arrivalLocal: string;
  durationMinutes: number;
  status: "scheduled" | "cancelled" | "departed";
  cabins: Cabin[];
  policies: {
    baggageVersion: number;
    extraBagPriceMinor: number;
    maxExtraBags: number;
    cancellationVersion: number;
    cancellationTiers: CancellationTier[];
  };
};

// ---- POST /flight-bookings/hold

export type PassengerCounts = {
  adults: number;
  children: number;
  infants: number;
};

export type Hold = {
  id: string;
  status: HoldStatus;
  expiresAt: string;
  legs: {
    flightId: string;
    cabinClass: CabinClass;
    seats: number;
    priceMinor: number;
    fareMinor: number;
  }[];
  passengers: PassengerCounts;
  fareTotalMinor: number;
  currency: string;
  bookingId?: string;
};

// ---- POST /flight-bookings (body)

export type PassengerInput = {
  fullName: string;
  dateOfBirth: string; // YYYY-MM-DD
  documentNumber: string;
};

export type ExtraBaggageInput = {
  passengerIndex: number;
  legIndex: number;
  extraBags: number;
};

// ---- Booking responses

export type AirportSnapshot = {
  airportId: string;
  iataCode: string;
  name: string;
  city?: string;
  timezone: string;
};

export type BookingLeg = {
  flightId: string;
  airlineName: string;
  airlineCode: string;
  flightNumber: string;
  cabinClass: CabinClass;
  seats: number;
  origin: AirportSnapshot;
  destination: AirportSnapshot;
  departureUtc: string;
  arrivalUtc: string;
  departureLocal: string;
  arrivalLocal: string;
  fareMinor: number;
  baggageMinor: number;
  policy: {
    baggageVersion: number;
    cancellationVersion: number;
    cancellationTiers: CancellationTier[];
    freeBags: number;
    maxBagKg: number;
    extraBagPriceMinor: number;
    maxExtraBags: number;
  };
};

export type BookingPassenger = {
  id: string;
  type: PassengerType;
  fullName: string;
  dateOfBirth: string;
  documentNumber: string;
};

export type BookingBaggage = ExtraBaggageInput & { priceMinor: number };

export type FlightBooking = {
  id: string;
  bookingReference: string;
  status: FlightBookingStatus;
  tripType: "one_way" | "round_trip";
  legs: BookingLeg[];
  passengers: BookingPassenger[];
  baggage: BookingBaggage[];
  seats: SeatAssignment[];
  changes: BookingChange[];
  fareTotalMinor: number;
  baggageTotalMinor: number;
  totalPriceMinor: number;
  currency: string;
  paymentDeadline: string;
  acceptedPolicy: {
    acceptedAt: string | null;
    baggageVersions: number[];
    cancellationVersions: number[];
  };
  confirmedAt?: string;
  cancellation?: {
    cancelledAt: string;
    cancelledBy: "user" | "airline";
    refundPercent: number;
    refundAmountMinor: number;
  };
  refund?: { deliveryStatus: "pending" | "delivered" };
  createdAt: string;
};

/** Member 4's refund record (PAY-03). Statuses are upper case. */
export type BookingRefund = {
  id: string;
  status: "PENDING" | "REFUNDED" | "FAILED";
  reason: "CANCELLATION" | "LATE_PAYMENT";
  amountMinor: number;
  currency: string;
};

export type FlightBookingDetail = FlightBooking & {
  refunds: BookingRefund[];
  pendingChange?: FlightChange;
};

export type FlightBookingPage = {
  items: FlightBooking[];
  meta: { page: number; limit: number; total: number; totalPages: number };
};

export type CancellationQuote = {
  bookingId: string;
  refundPercent: number;
  refundAmountMinor: number;
  currency: string;
};

export type ETicket = {
  bookingReference: string;
  passengers: BookingPassenger[];
  legs: BookingLeg[];
  baggage: BookingBaggage[];
  totalPriceMinor: number;
  currency: string;
  confirmedAt: string;
};

// ---- FLT-28 seats

export type SeatAssignment = { passengerIndex: number; legIndex: number; seat: string };

export type SeatMap = {
  flightId: string;
  cabinClass: CabinClass;
  columns: string[];
  seats: { seat: string; status: "free" | "taken" }[];
};

// ---- FLT-27 change flight

export type BookingChange = {
  changeId: string;
  changedAt: string;
  legIndex: number;
  fromFlightNumber: string;
  fromDepartureUtc: string;
  differenceMinor: number;
};

export type ChangeQuote = {
  flightId: string;
  flightNumber: string;
  airlineName: string;
  departureUtc: string;
  arrivalUtc: string;
  cabinClass: CabinClass;
  availableSeats?: number;
  newLegPriceMinor: number;
  currentLegPriceMinor: number;
  differenceMinor: number;
  currency: string;
};

export type FlightChange = {
  id: string;
  status: "pending_payment" | "applied" | "expired";
  bookingId: string;
  legIndex: number;
  quote: ChangeQuote;
  paymentDeadline: string;
  paymentRequired?: { bookingType: "flight"; bookingId: string; amountMinor: number; currency: string };
};

export type ChangeResult = { applied: boolean; change: FlightChange; booking: FlightBooking };
