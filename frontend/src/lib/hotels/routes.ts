export const hotelRoutes = {
  search: "/hotels",
  detail: (id: string) => `/hotels/${id}`,
  bookings: "/hotels/bookings",
  booking: (id: string) => `/hotels/bookings/${id}`,
};

export const hotelCheckoutRoute = (bookingId: string) => `/checkout/hotel/${bookingId}`;
