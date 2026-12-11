// Routes of the flight booking pages (Member 6) and the routes of other
// modules they link to. Change a path here and every link follows.

export const flightBookingRoutes = {
  /**
   * Hand-off from Member 2's flight search results. Query parameters:
   * outbound, return (optional), cabin, returnCabin (optional, defaults to
   * cabin), adults, children, infants. See lib/flight-bookings/params.ts.
   */
  book: "/flights/book",
  list: "/flights/bookings",
  detail: (id: string) => `/flights/bookings/${id}`,
  ticket: (id: string) => `/flights/bookings/${id}/ticket`,
  /** Member 6's PDF endpoint, served through the /api rewrite. */
  ticketPdf: (id: string) => `/api/flight-bookings/${id}/e-ticket/pdf`,
};

/** Member 4's checkout page: policies, payment, retry, expiry, confirmation. */
export const checkoutRoute = (bookingId: string) => `/checkout/flight/${bookingId}`;

/** Member 2's flight search page. TODO: confirm the path with Member 2. */
export const flightSearchRoute = "/flights";

/**
 * Member 1's login page. TODO: confirm the path and the name of the
 * "return to" parameter with Member 1, or use their helper once it exists.
 */
export const LOGIN_ROUTE = "/login";

export function loginHref(returnTo: string): string {
  return `${LOGIN_ROUTE}?next=${encodeURIComponent(returnTo)}`;
}
