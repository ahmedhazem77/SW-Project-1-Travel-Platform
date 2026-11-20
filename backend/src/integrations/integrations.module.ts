export interface UpcomingBookingsPort {
  hasUpcomingConfirmedBookings(userId: string): Promise<boolean>;
}

export interface AdminBookingRow {
  createdAt?: Date | string;
  [key: string]: unknown;
}

export interface ProviderAdminPort {
  exists(id: string): Promise<boolean>;
  setActive(id: string, active: boolean): Promise<void>;
  listForAdmin(query: unknown): Promise<{ data: AdminBookingRow[]; total: number }>;
}

export interface NotificationPort {
  notify(userId: string, type: string, title: string, message: string): Promise<void>;
}

export interface CurrencyPort {
  getSupportedCurrencies(): Promise<string[]>;
}

export const FLIGHT_BOOKING_CHECK = Symbol('FLIGHT_BOOKING_CHECK');
export const HOTEL_BOOKING_CHECK = Symbol('HOTEL_BOOKING_CHECK');
export const AIRLINE_ADMIN = Symbol('AIRLINE_ADMIN');
export const HOTEL_ADMIN = Symbol('HOTEL_ADMIN');
export const ADMIN_NOTIFICATIONS = Symbol('ADMIN_NOTIFICATIONS');
export const REFERENCE_CURRENCIES = Symbol('REFERENCE_CURRENCIES');