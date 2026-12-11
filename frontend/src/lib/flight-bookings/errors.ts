import { ApiError } from "@/lib/api";

/**
 * Turns a failed booking request into a sentence for the user. Member 2's
 * 400 and 409 messages are already written for people ("Not enough seats
 * left on the selected flight"), so they are shown as they are.
 */
export function friendlyBookingError(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "We could not reach the booking service. Check your connection and try again.";
  }
  switch (error.status) {
    case 400:
    case 409:
      return error.message;
    case 401:
      return "Your session has ended. Please log in again.";
    case 403:
      return /password/i.test(error.message)
        ? "You need to change your password before you can book."
        : "Only traveller accounts can book flights.";
    case 404:
      return "This flight or booking no longer exists.";
    case 429:
      return "Too many requests. Please wait a moment and try again.";
    default:
      return "The booking service is not responding. Please try again in a moment.";
  }
}
