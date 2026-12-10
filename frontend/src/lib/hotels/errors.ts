import { ApiError } from "@/lib/api";

/** Backend 400/409 messages for hotels are already written for people. */
export function friendlyHotelError(error: unknown, fallbackForbidden = "Only traveller accounts can do this."): string {
  if (!(error instanceof ApiError)) {
    return "We could not reach the hotel service. Check your connection and try again.";
  }
  switch (error.status) {
    case 400:
    case 409:
    case 422:
      return error.message;
    case 401:
      return "Your session has ended. Please log in again.";
    case 403:
      return /password/i.test(error.message) ? "You need to change your password first." : error.message || fallbackForbidden;
    case 404:
      return "This hotel or booking no longer exists.";
    case 429:
      return "Too many requests. Please wait a moment and try again.";
    default:
      return "The hotel service is not responding. Please try again in a moment.";
  }
}
