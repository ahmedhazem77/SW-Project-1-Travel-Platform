// ACC-01 / ACC-07a / ACC-08: at least 8 characters, one letter, one digit
// (72 is bcrypt's byte limit)
export const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
export const PASSWORD_MESSAGE =
  'Password must be 8 to 72 characters and include at least one letter and one digit';

// ACC-02: creating a flight or hotel booking needs a verified email
export const BOOKING_CREATE_PATH = /\/(flight-bookings(\/hold)?|hotel-bookings)\/?$/;
