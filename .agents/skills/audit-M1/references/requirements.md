# Official requirements workbook (Milestone audit reference)

Source: `Final_ SP1_Reviewed_Requirements.xlsx` (the authoritative requirements; the project description says the workbook wins on individual rules). Text is verbatim. The **Owner** line is the team's attribution, derived from the AGENTS.md ownership table; it is not part of the workbook.

Owners: M1 auth/users/admin · M2 airlines/flights/flight-bookings · M3 hotels/rooms/hotel-bookings · M4 payments/refunds/notifications · M5 itineraries (activities, budgets) · M6 blog/comments/reports/reviews/reference/media/tickets.

The workbook gives no marks or weights. **Complexity** (Low/Medium/High) is the only sizing it provides.

## Mandatory — 104 rows

### ACC-01
- Module: Accounts & Admin · Actors: Guest · Depends on: None · Complexity: Low
- Owner: M1
- Requirement: The system shall allow a guest to register by entering name, unique email, password and a mandatory terms-and-privacy consent checkbox. The password must have at least 8 characters, including at least one letter and one digit. The system shall reject the form with an inline error if the email is invalid or already registered, the password breaks these rules, or consent is not given.

### ACC-04
- Module: Accounts & Admin · Actors: Registered User, Admin, Hotel Moderator, Airline Moderator · Depends on: ACC-01 · Complexity: Medium
- Owner: M1
- Requirement: The system shall allow a registered user, admin or moderator to log in with email and password and land on their role's home page. On failure it shall show a generic "invalid email or password" message. Suspended accounts shall see an "account suspended" message.

### ACC-05
- Module: Accounts & Admin · Actors: System · Depends on: ACC-04 · Complexity: Medium
- Owner: M1
- Requirement: After 5 consecutive failed login attempts, the system shall lock the account for 15 minutes and show a lockout message. A successful login resets the counter.

### ACC-06
- Module: Accounts & Admin · Actors: Any logged-in user · Depends on: ACC-04,ACC-19 · Complexity: Medium
- Owner: M1
- Requirement: The system shall allow a logged-in user to log out, which clears the authentication cookies and revokes the refresh token on the server. A session with no authenticated request for 30 minutes shall expire and require a new login.

### ACC-07a
- Module: Accounts & Admin · Actors: Admin · Depends on: ACC-04, ACC-14 · Complexity: Low
- Owner: M1
- Requirement: The system shall allow an admin to reset a user's or moderator's password to a temporary password. The account must set a new password that meets the password rules at its next login.

### ACC-08
- Module: Accounts & Admin · Actors: Any logged-in user · Depends on: ACC-04 · Complexity: Low
- Owner: M1
- Requirement: The system shall allow a logged-in user to change their password by entering the current password and a new one that meets the rules.

### ACC-09
- Module: Accounts & Admin · Actors: Any logged-in user · Depends on: ACC-04 · Complexity: Low
- Owner: M1
- Requirement: The system shall allow any logged-in user to edit name, phone number and preferred currency, saving only if all fields pass validation.

### ACC-10
- Module: Accounts & Admin · Actors: Guest · Depends on: ACC-04 · Complexity: Medium
- Owner: M1 (backend: 401 on restricted actions; redirect/return is frontend)
- Requirement: The system shall send a guest who attempts a restricted action (book, review, post) to login and return them to that action afterwards.

### ACC-11
- Module: Accounts & Admin · Actors: System · Depends on: ACC-04 · Complexity: Medium
- Owner: M1
- Requirement: The system shall restrict access to bookings and private itineraries to their owner, except that admins may view all bookings (ACC-17) and moderators may view bookings for their own hotel or airline (FLT-29, HTL-22). Unauthorised requests shall be rejected (403/404).

### ACC-12
- Module: Accounts & Admin · Actors: Registered User · Depends on: ACC-04, GEN-11 · Complexity: Medium
- Owner: M1; upcoming-booking checks come from M2 (flights) and M3 (hotels) via DI
- Requirement: The system shall allow a registered user to deactivate their own account after confirmation. Deactivation is blocked while the user has upcoming Confirmed bookings. A deactivated user cannot log in; their posts and public itineraries are hidden, and their comments and reviews are shown as "Deleted user".

### ACC-13
- Module: Accounts & Admin · Actors: Admin · Depends on: ACC-04, FLT-01, HTL-01 · Complexity: Medium
- Owner: M1
- Requirement: The system shall allow an admin to create a hotel or airline moderator account (name, email, role) linked to exactly one hotel or airline, with a temporary password set by the admin. The moderator must change the password on first login.

### ACC-14
- Module: Accounts & Admin · Actors: Admin · Depends on: ACC-04 · Complexity: Low
- Owner: M1
- Requirement: The system shall allow an admin to view a paginated list of all accounts (name, email, role, status, registration date) and to search by name or email and filter by role and status.

### ACC-15
- Module: Accounts & Admin · Actors: Admin · Depends on: ACC-13, GEN-01 · Complexity: Medium
- Owner: M1; hiding/blocking a deactivated provider is enforced by M2 (airline) and M3 (hotel); notifications via M4
- Requirement: The system shall allow an admin to suspend and reactivate a moderator account (a suspended moderator cannot log in) and, separately, to deactivate and reactivate a hotel or airline. A deactivated provider's listings are hidden from search and cannot be booked; existing Confirmed bookings remain valid. Affected parties receive an in-app notification.

### ACC-16
- Module: Accounts & Admin · Actors: Admin · Depends on: ACC-14 · Complexity: Low
- Owner: M1
- Requirement: The system shall allow an admin to suspend and reactivate registered users (for example, for abusive content). Suspended users cannot log in, their existing bookings remain valid, and their content stays visible unless hidden through GEN-10.

### ACC-17
- Module: Accounts & Admin · Actors: Admin · Depends on: FLT-23, HTL-17 · Complexity: Low
- Owner: M1; booking data comes from M2 and M3 via DI
- Requirement: The system shall allow an admin to view a read-only list of all flight and hotel bookings (reference, user, provider, dates, amount, status), filterable by type, status and date range.

### FLT-01
- Module: Flights · Actors: Admin, Airline Moderator · Depends on: GEN-08 · Complexity: Low
- Owner: M2
- Requirement: The system shall allow an admin to create an airline profile and an airline moderator to edit their airline's profile (name, code, logo).

### FLT-02
- Module: Flights · Actors: System · Depends on: GEN-12 · Complexity: Low
- Owner: M2; airport records and IANA time zones are M6 reference data
- Requirement: The system shall provide a predefined, read-only list of airports (IATA code, name, city, country, IANA time zone) loaded at setup. Flight creation and flight search shall accept only airports from this list.

### FLT-03
- Module: Flights · Actors: Airline Moderator · Depends on: FLT-01, FLT-02 · Complexity: Medium
- Owner: M2
- Requirement: The system shall allow an airline moderator to create a flight with flight number, departure and arrival airports, and departure and arrival date-times entered in each airport's local time and stored in UTC. It shall reject identical airports, an arrival not after departure (compared in UTC), a departure in the past, and a duplicate flight number for the same airline on the same departure date.

### FLT-04
- Module: Flights · Actors: Airline Moderator · Depends on: FLT-03 · Complexity: Medium
- Owner: M2
- Requirement: The system shall allow an airline moderator to define cabin categories per flight from the fixed set {Economy, Premium Economy, Business, First}, each used at most once per flight, with a seat count (whole number, >0), price (>0), free baggage allowance (bag count) and maximum weight (kg) per bag.

### FLT-05
- Module: Flights · Actors: Airline Moderator · Depends on: FLT-03, FLT-04, GEN-01, FLT-30 · Complexity: Medium
- Owner: M2
- Requirement: The system shall allow an airline moderator to edit departure/arrival times, cabin prices and cabin seat counts of their own Scheduled flights. Airports cannot be changed once the flight has any booking. Seat counts cannot be reduced below seats already booked or held. Price changes do not affect existing bookings. Any time change sends an in-app notification to passengers with Confirmed bookings.

### FLT-06
- Module: Flights · Actors: Airline Moderator · Depends on: FLT-23, PAY-03, GEN-01, FLT-30 · Complexity: Medium
- Owner: M2
- Requirement: The system shall allow an airline moderator to cancel a Scheduled flight after confirmation. The flight becomes Cancelled and is hidden from search; all its Confirmed bookings become Cancelled with a 100% refund (PAY-03); pending seat holds are released; passengers receive an in-app notification.

### FLT-08
- Module: Flights · Actors: Airline Moderator · Depends on: FLT-04 · Complexity: Low
- Owner: M2
- Requirement: The system shall allow an airline moderator to define a price per extra bag (>0) and a maximum number of extra bags per passenger (>=0). Each extra bag has the same maximum weight as the cabin's free baggage allowance.

### FLT-09
- Module: Flights · Actors: Airline Moderator · Depends on: FLT-01 · Complexity: Medium
- Owner: M2
- Requirement: The system shall allow an airline moderator to define cancellation tiers, each with a unique days-before-departure threshold (integer >=0) and a refund percentage (0-100%). The refund for a cancellation uses the tier with the highest threshold not exceeding the days remaining; if no tier applies, the refund is 0%.

### FLT-11
- Module: Flights · Actors: Guest, Registered User · Depends on: FLT-02, FLT-03, FLT-04, FLT-22 · Complexity: High
- Owner: M2
- Requirement: The system shall allow a guest or registered user to search flights by selecting a departure airport, arrival airport, departure date (local date at the departure airport) and number of passengers; list Scheduled flights of active airlines on that date whose available seats (total - booked - held) are sufficient; allow the user to select a flight and cabin category to continue; or show "no flights found" when no match exists.

### FLT-12
- Module: Flights · Actors: Guest, Registered User · Depends on: FLT-11, FLT-19 · Complexity: High
- Owner: M2
- Requirement: The system shall support: (a) round-trip search returning outbound and return options, booked as one booking with two segments, one payment and one reference, and cancelled as a whole using the outbound segment's tier; (b) passenger types adult (12+), child (2-11) and infant (<2): adults and children pay the cabin fare and occupy a seat, infants pay 10% of the fare and occupy no seat, each booking needs at least one adult and no more infants than adults, and the type is validated against the date of birth (FLT-19); (c) an optional cabin-class filter in search.

### FLT-15
- Module: Flights · Actors: Guest, Registered User · Depends on: FLT-11 · Complexity: Medium
- Owner: M2
- Requirement: The system shall allow a guest or registered user to filter flight results by an inclusive minimum and maximum price while preserving the other search criteria, show an error if min > max, and sort results by price, duration or departure time.

### FLT-17
- Module: Flights · Actors: Guest, Registered User · Depends on: FLT-11 · Complexity: Low
- Owner: M2
- Requirement: The system shall provide a flight details page showing airline, flight number, airports, local departure and arrival times, duration, each cabin category with price, seats remaining and baggage allowance, and the airline's cancellation policy.

### FLT-19
- Module: Flights · Actors: Registered User · Depends on: FLT-11, FLT-08 · Complexity: Medium
- Owner: M2
- Requirement: The system shall allow a registered user, during booking, to enter each passenger's full name, date of birth and passport/ID number and optionally add extra baggage (bags and weight) per passenger up to the airline's maximum, with any baggage fee added to the booking total.

### FLT-21
- Module: Flights · Actors: Registered User · Depends on: FLT-19 · Complexity: Low
- Owner: M2
- Requirement: The system shall show a booking summary (flight, passengers, baggage, total) before payment.

### FLT-22
- Module: Flights · Actors: System · Depends on: FLT-11, GEN-11 · Complexity: High
- Owner: M2
- Requirement: When a user proceeds to payment, the system shall atomically reserve the requested seats only if enough remain, creating a booking in Pending Payment status held for 10 minutes. If payment does not succeed within the hold, the booking becomes Expired and the seats are released. Concurrent requests shall never result in more seats booked than available.

### FLT-23
- Module: Flights · Actors: System · Depends on: FLT-21, FLT-22, PAY-01, PAY-02, GEN-01 · Complexity: Medium
- Owner: M2 (booking data) + M6 (`tickets` module renders the e-ticket)
- Requirement: After successful payment, the system shall set the flight booking to Confirmed, convert the held seats into booked seats, generate a unique booking reference, show a confirmation page, send an in-app notification with the booking details, and offer a downloadable e-ticket (PDF).

### FLT-25
- Module: Flights · Actors: Registered User · Depends on: FLT-23 · Complexity: Low
- Owner: M2
- Requirement: The system shall allow a registered user to view their flight bookings grouped as Upcoming, Past and Cancelled, showing reference, flight, date, passengers, cabin and status, and to open full details.

### FLT-26
- Module: Flights · Actors: Registered User · Depends on: FLT-23, FLT-09, PAY-03 · Complexity: Medium
- Owner: M2
- Requirement: The system shall allow a registered user to cancel their own Confirmed flight booking any time before departure, after viewing the refund amount computed from the airline's tiers (FLT-09) and confirming. The booking becomes Cancelled, its seats return to inventory and a refund is created (PAY-03). Cancellation after departure is blocked.

### FLT-29
- Module: Flights · Actors: Airline Moderator · Depends on: FLT-23 · Complexity: Low
- Owner: M2
- Requirement: The system shall allow an airline moderator to view, per flight, its bookings (reference, passenger names, cabin, seats and status: Confirmed or Cancelled), see seats remaining per category, and view or export the passenger list as CSV.

### HTL-01
- Module: Hotels · Actors: Admin, Hotel Moderator · Depends on: GEN-08,GEN-12 · Complexity: Low
- Owner: M3
- Requirement: The system shall allow an admin to create a hotel profile and a hotel moderator to edit their hotel's profile (name, address, city and country, description, photos, star class, amenities).

### HTL-02
- Module: Hotels · Actors: Guest, Registered User · Depends on: HTL-01 · Complexity: Low
- Owner: M3
- Requirement: The system shall provide a hotel details page showing the hotel profile, photos, amenities, check-in and check-out times, cancellation policy, average rating and reviews, and the available rooms when dates are provided.

### HTL-03
- Module: Hotels · Actors: Hotel Moderator · Depends on: HTL-01 · Complexity: Low
- Owner: M3
- Requirement: The system shall allow a hotel moderator to add a room (an individually bookable unit) with a room number/name unique within the hotel, type, number of beds, maximum occupancy (>=1) and price per night (>0).

### HTL-04
- Module: Hotels · Actors: Hotel Moderator · Depends on: HTL-03 · Complexity: Medium
- Owner: M3
- Requirement: The system shall allow a hotel moderator to define non-overlapping date ranges when a room is bookable.

### HTL-05
- Module: Hotels · Actors: Hotel Moderator · Depends on: HTL-03 · Complexity: Medium
- Owner: M3
- Requirement: The system shall allow a hotel moderator to edit a room's beds, occupancy, price and availability. Price changes do not affect existing reservations, and availability cannot be removed for dates with confirmed reservations.

### HTL-06
- Module: Hotels · Actors: Hotel Moderator · Depends on: HTL-04, HTL-03 · Complexity: Medium
- Owner: M3
- Requirement: The system shall allow a hotel moderator to block date ranges for a room and to deactivate or delete a room. Blocking, deactivation or deletion is rejected if it overlaps any Confirmed or Pending Payment reservation. Deactivated rooms are excluded from search; deletion is allowed only for rooms that have never been reserved.

### HTL-08
- Module: Hotels · Actors: Hotel Moderator · Depends on: HTL-04 · Complexity: Medium
- Owner: M3
- Requirement: The system shall allow a hotel moderator to view each room's status for a chosen date range as Available, Booked (with reservation reference) or Blocked.

### HTL-09
- Module: Hotels · Actors: Hotel Moderator · Depends on: HTL-01 · Complexity: Low
- Owner: M3
- Requirement: The system shall allow a hotel moderator to set the hotel's standard check-in and check-out times, shown on the hotel page and the booking summary.

### HTL-10
- Module: Hotels · Actors: Hotel Moderator · Depends on: HTL-01 · Complexity: Medium
- Owner: M3
- Requirement: The system shall allow a hotel moderator to define cancellation tiers, each with a unique days-before-check-in threshold (integer >=0) and a refund percentage (0-100%), applied with the same selection rule as FLT-09.

### HTL-11
- Module: Hotels · Actors: Guest, Registered User · Depends on: HTL-03, HTL-04, HTL-06, HTL-18 · Complexity: High
- Owner: M3
- Requirement: The system shall allow a guest or registered user to search hotels by city or country, check-in date, check-out date, number of guests and number of rooms (default 1). It shall list active hotels that have at least that many rooms free for the whole stay whose combined maximum occupancy covers the guests. Check-out must be after check-in, and check-in cannot be in the past.

### HTL-12
- Module: Hotels · Actors: Guest, Registered User · Depends on: HTL-11, HTL-23 · Complexity: Medium
- Owner: M3
- Requirement: The system shall allow a guest or registered user to filter hotel results by an inclusive minimum and maximum price per night (price of the cheapest qualifying room) and by minimum average rating (1-5; unrated hotels are excluded when a rating filter is set), and sort the results by that price or by rating.

### HTL-15
- Module: Hotels · Actors: Guest, Registered User · Depends on: HTL-11 · Complexity: Medium
- Owner: M3
- Requirement: The system shall allow a guest or registered user to view all of a hotel's rooms that are free for the searched dates, showing type, beds, maximum occupancy, price per night and total stay price, and to select one or more of them to book.

### HTL-16
- Module: Hotels · Actors: Registered User · Depends on: HTL-11, HTL-03, HTL-15 · Complexity: High
- Owner: M3
- Requirement: The system shall allow a registered user to book one or more available rooms in the same hotel for the same dates in one reservation, assigning adults and children (ages 0-17) to each room, with at least one adult per reservation. No room's guests may exceed its maximum occupancy. The total price is the sum over rooms of nights x that room's price at booking time.

### HTL-17
- Module: Hotels · Actors: System · Depends on: HTL-16, PAY-01, PAY-02, GEN-01 · Complexity: Medium
- Owner: M3; payment verification M4; notification M4
- Requirement: After successful payment, the system shall set the reservation (all its rooms) to Confirmed, generate a unique booking reference, show a confirmation page and send an in-app notification with the reservation details.

### HTL-18
- Module: Hotels · Actors: System · Depends on: HTL-16, GEN-11 · Complexity: High
- Owner: M3
- Requirement: When a user proceeds to payment, the system shall hold all selected rooms together for 10 minutes as one Pending Payment reservation. If any room overlaps a Confirmed reservation, an unexpired hold or a blocked range, the whole request is rejected and nothing is held. If payment does not succeed within the hold, the reservation becomes Expired and the rooms are released. Dates must satisfy check-out after check-in and check-in not in the past.

### HTL-20
- Module: Hotels · Actors: Registered User · Depends on: HTL-17 · Complexity: Low
- Owner: M3
- Requirement: The system shall allow a registered user to view their hotel reservations grouped as Upcoming, Past and Cancelled, showing reference, hotel, rooms, dates, guests, total and status, and to open full details.

### HTL-21
- Module: Hotels · Actors: Registered User · Depends on: HTL-17, HTL-10, PAY-03 · Complexity: Medium
- Owner: M3; refund creation M4
- Requirement: The system shall allow a registered user to cancel their own Confirmed reservation as a whole before the check-in date, after viewing the refund computed from the hotel's tiers (HTL-10) on the full total. The reservation becomes Cancelled, all its rooms are released for those dates and a refund is created (PAY-03). Partial cancellation is not supported.

### HTL-22
- Module: Hotels · Actors: Hotel Moderator · Depends on: HTL-17 · Complexity: Low
- Owner: M3
- Requirement: The system shall allow a hotel moderator to view reservations for their hotel (guest, dates, status).

### HTL-23
- Module: Hotels · Actors: Registered User · Depends on: HTL-17, GEN-11 · Complexity: Medium
- Owner: M3 (Completed transition, review eligibility) + M6 (review create/edit/delete, average recalculation)
- Requirement: A Confirmed reservation becomes Completed once its check-out date has passed. The system shall allow the user to submit one rating (1-5) and an optional review (max 1000 characters) per Completed reservation, regardless of the number of rooms, and later edit or delete it. The hotel's average rating is recalculated accordingly.

### HTL-24
- Module: Hotels · Actors: Guest, Registered User · Depends on: HTL-23 · Complexity: Low
- Owner: M6 (reviews); M3 shows the rating summary on hotel details
- Requirement: The system shall allow a guest or registered user to view a hotel's average rating, number of ratings and reviews (newest first, paginated).

### PAY-01
- Module: Payments & Policies · Actors: Registered User · Depends on: FLT-21, HTL-16, FLT-22, HTL-18 · Complexity: High
- Owner: M4; booking confirmation through M2/M3 internal interfaces
- Requirement: The system shall allow a registered user to pay for a Pending Payment flight booking or hotel reservation within its hold period using Stripe in test mode (Stripe Elements / PaymentIntents), so that card details never reach the backend. The booking is confirmed only after the backend verifies that the PaymentIntent succeeded (via Stripe webhook). On failure an error is shown and the user may retry until the hold expires; when the hold expires the PaymentIntent is cancelled. Only the Stripe payment ID, amount, currency and status are stored.

### PAY-02
- Module: Payments & Policies · Actors: Registered User · Depends on: FLT-04, FLT-08, FLT-09, HTL-09, HTL-10 · Complexity: Low
- Owner: M4; policy data owned by M2 (airline) and M3 (hotel)
- Requirement: Before payment, the system shall show the provider's policies (airline: cancellation and baggage policies; hotel: cancellation policy and check-in/check-out times) and require an acceptance checkbox. Payment is blocked until accepted, and acceptance is stored with a timestamp.

### PAY-03
- Module: Payments & Policies · Actors: System · Depends on: PAY-01, FLT-09, HTL-10, GEN-01 · Complexity: Medium
- Owner: M4; cancellation amounts computed by M2/M3
- Requirement: For every cancellation with a positive refund amount (user cancellations per the provider's tiers; provider-initiated cancellations at 100%), the system shall issue a refund through the Stripe Refunds API, record it, and show its status (Pending, Refunded, Failed) on the booking details. The user receives an in-app notification.

### ITN-01
- Module: Itineraries · Actors: Registered User · Depends on: ACC-04, GEN-12 · Complexity: Low
- Owner: M5
- Requirement: The system shall allow a registered user to create an itinerary with a required title (max 100 characters), one or more countries selected from a predefined list and a start date; edit its title, countries and start date; and delete it after confirmation. It is private by default. When deleted, it disappears from public search, while clones previously made by other users remain unaffected.

### ITN-03
- Module: Itineraries · Actors: Registered User · Depends on: ITN-01 · Complexity: Low
- Owner: M5
- Requirement: The system shall allow a user to list their itineraries (title, countries, start date, days and visibility), most recently updated first, and open any itinerary to view its full details.

### ITN-05
- Module: Itineraries · Actors: Registered User · Depends on: ITN-01,GEN-12 · Complexity: Medium
- Owner: M5
- Requirement: The system shall allow a user to add days to their itinerary and edit each day's city (selected from the predefined city list shared with hotels and airports) and notes. Days are numbered sequentially, their dates derive from the itinerary start date, and an itinerary has at most 60 days.

### ITN-07
- Module: Itineraries · Actors: Registered User · Depends on: ITN-05 · Complexity: Medium
- Owner: M5
- Requirement: The system shall allow a user to delete a day after confirmation. Remaining days are renumbered, and dates and budget totals are recalculated.

### ITN-08
- Module: Itineraries · Actors: Registered User · Depends on: ITN-05 · Complexity: Medium
- Owner: M5
- Requirement: The system shall allow a user to move a day to a new position, with days renumbered and dates and groupings recalculated.

### ITN-09
- Module: Itineraries · Actors: Registered User · Depends on: ITN-05 · Complexity: Medium
- Owner: M5
- Requirement: The system shall require each itinerary day to have a city and shall display consecutive days in the same city as a group, with the group's day count and budget subtotal.

### ITN-10
- Module: Itineraries · Actors: Registered User · Depends on: ITN-05 · Complexity: Low
- Owner: M5
- Requirement: The system shall allow a user to add, edit and delete activities for an itinerary day, including name, description, optional time and optional cost.

### ITN-12
- Module: Itineraries · Actors: Registered User · Depends on: ITN-10, GEN-08 · Complexity: Medium
- Owner: M5; image validation/storage via M6 media
- Requirement: The system shall allow a user to attach images to and remove images from an activity under the shared media-upload rule (GEN-08).

### ITN-14
- Module: Itineraries · Actors: Registered User · Depends on: ITN-05, ITN-10, ITN-16 · Complexity: Medium
- Owner: M5
- Requirement: The system shall allow a user to add, edit and delete non-negative budget entries for each day across food, accommodation, in-city transport and activities in a selected currency, and show the itinerary's total budget broken down by category and by day. Totals include budget entries, activity costs from ITN-10 (counted under Activities) and intercity transport entries (ITN-16).

### ITN-16
- Module: Itineraries · Actors: Registered User · Depends on: ITN-05 · Complexity: Low
- Owner: M5
- Requirement: The system shall allow a user to add, edit and delete a transport cost entry (mode, from-city, to-city, amount, currency, day).

### ITN-18
- Module: Itineraries · Actors: Registered User, System · Depends on: ITN-14, ACC-09, PAY-04 · Complexity: Medium
- Owner: M5
- Requirement: The system shall convert all itinerary budget amounts to the user's preferred currency (from the supported currency list) using exchange rates fetched once per day from a configured public exchange-rate API and cached in the database, and show the rate date. If the API is unavailable, the last cached rates are used. Booking prices are not converted (PAY-04).

### ITN-20
- Module: Itineraries · Actors: Registered User · Depends on: ITN-01 · Complexity: Low
- Owner: M5
- Requirement: The system shall allow a user to set an itinerary's visibility to Public or Private. Public itineraries appear in shared search and are read-only to other users. Setting Private removes them immediately.

### ITN-21
- Module: Itineraries · Actors: Guest, Registered User · Depends on: ITN-20 · Complexity: Medium
- Owner: M5
- Requirement: The system shall allow a guest or registered user to search public itineraries by keyword matching title, country or city; filter results by duration (min/max days) and by country or city; and view a public itinerary read-only with author, days, activities and budget. A registered user may clone it; the clone includes all days, activities and budgets, is private, credits the original author and is independent of the original.

### ITN-25
- Module: Itineraries · Actors: Registered User · Depends on: ITN-09, HTL-11 · Complexity: Medium
- Owner: M5; must reuse M3 hotel search via DI
- Requirement: The system shall allow a user to pick a city group in their itinerary and view hotels available for that group's dates (check-in = date of the group's first day, check-out = the day after its last day) and a guest count and number of rooms they enter, reusing hotel search (HTL-11).

### ITN-26
- Module: Itineraries · Actors: Registered User · Depends on: FLT-02, FLT-11, FLT-12, ITN-05 · Complexity: Medium
- Owner: M5; must reuse M2 flight search via DI
- Requirement: The system shall allow a user to search one-way or round-trip flights from a chosen origin airport to any airport in the city of the itinerary's first day. The outbound date defaults to the start date and the return date to the last day's date; the search reuses FLT-11 and FLT-12.

### BLG-01
- Module: Blog · Actors: Registered User · Depends on: ACC-04 · Complexity: Low
- Owner: M6
- Requirement: The system shall allow a registered user to create a post with a required title and body, optional tags and images, and save it as Draft or Publish. Published posts appear in the author's blog and in search.

### BLG-02
- Module: Blog · Actors: Guest, Registered User · Depends on: BLG-01, BLG-08 · Complexity: Low
- Owner: M6
- Requirement: The system shall allow a guest or registered user to browse a paginated list of published posts filterable by tag, and open a post page showing title, author, date, body, tags, images, like count and comments. Liking, commenting and reporting require login (ACC-10).

### BLG-03
- Module: Blog · Actors: Registered User · Depends on: BLG-01 · Complexity: Low
- Owner: M6
- Requirement: The system shall allow a user to list their own posts, including drafts, with title, status, date, like count and comment count.

### BLG-04
- Module: Blog · Actors: Registered User · Depends on: BLG-01 · Complexity: Low
- Owner: M6
- Requirement: The system shall allow an author to edit and delete their own posts.

### BLG-05
- Module: Blog · Actors: Registered User · Depends on: BLG-01 · Complexity: Low
- Owner: M6
- Requirement: The system shall allow a user to comment on a published post (non-empty, max 500 characters), shown in chronological order.

### BLG-06
- Module: Blog · Actors: Registered User · Depends on: BLG-01 · Complexity: Low
- Owner: M6
- Requirement: The system shall allow a user to like a post once and remove the like, showing the like count.

### BLG-07
- Module: Blog · Actors: Registered User · Depends on: BLG-05 · Complexity: Low
- Owner: M6
- Requirement: The system shall allow a user to edit and delete their own comments.

### BLG-08
- Module: Blog · Actors: Registered User · Depends on: BLG-01 · Complexity: Low
- Owner: M6
- Requirement: The system shall allow an author to add up to 5 tags (max 30 characters each) to a post and edit them later. Tags are searchable and clickable to list matching posts.

### BLG-09
- Module: Blog · Actors: Guest, Registered User · Depends on: BLG-01 · Complexity: Medium
- Owner: M6
- Requirement: The system shall allow a guest or registered user to search published posts by keyword in title, tags or author name, showing title, author, date and excerpt, or "no results". Results are ordered by interaction score (likes + comments) descending, with newest first as a tie-breaker.

### BLG-10
- Module: Blog · Actors: Registered User · Depends on: BLG-01, GEN-08 · Complexity: Medium
- Owner: M6 (blog + media)
- Requirement: The system shall allow an author to attach images to a post under the shared media-upload rule (GEN-08) and remove them.

### BLG-12
- Module: Blog · Actors: Guest, Registered User · Depends on: BLG-01, ITN-20 · Complexity: Low
- Owner: M6
- Requirement: The system shall provide a public author page showing the author's name, join date, published posts and public itineraries.

### GEN-01
- Module: Cross-cutting · Actors: System · Depends on: None · Complexity: Medium
- Owner: M4 (notification service: unread count, list, mark read) + every module that emits events (M1, M2, M3)
- Requirement: The system shall show in-app notifications (unread count, notification list, mark as read) for booking confirmation, cancellation and refund, flight schedule change, and account or provider suspension.

### GEN-02
- Module: Cross-cutting · Actors: System · Depends on: None · Complexity: Low
- Owner: ALL (DTO validation with field-level messages); inline display is frontend
- Requirement: The system shall show field-level validation messages on all forms.

### GEN-03
- Module: Cross-cutting · Actors: System · Depends on: None · Complexity: Low
- Owner: ALL destructive endpoints (backend part only if an explicit confirm/quote step exists); dialog is frontend
- Requirement: The system shall ask for confirmation before destructive actions (delete, cancel).

### GEN-04
- Module: Cross-cutting · Actors: System · Depends on: None · Complexity: Low
- Owner: ALL lists return 200 with an empty array; empty-state UI is frontend
- Requirement: The system shall show friendly empty states when a list or search has no results.

### GEN-05
- Module: Cross-cutting · Actors: System · Depends on: None · Complexity: Low
- Owner: ALL list endpoints (default page size 10)
- Requirement: The system shall paginate every list longer than 10 rows (page size 10).

### GEN-06
- Module: Cross-cutting · Actors: System · Depends on: FLT-02, FLT-03 · Complexity: Medium
- Owner: M2 (+ M6 airport time-zone data, M6 tickets local times)
- Requirement: The system shall show flight times in each airport's local time zone.

### GEN-07
- Module: Cross-cutting · Actors: System · Depends on: ACC-15, ACC-16, GEN-10 · Complexity: Low
- Owner: M1 (audit log store/endpoint) + every admin/moderation action (M6 report resolution)
- Requirement: The system shall keep an audit log of admin actions (suspensions, deletions).

### GEN-08
- Module: Cross-cutting · Actors: System · Depends on: None · Complexity: Medium
- Owner: M6 media (+ consumers: M3 hotel photos, M5 activity images, M6 blog images)
- Requirement: The system shall accept image uploads in JPG or PNG format, up to 5 MB each, with up to 5 images per post, activity or hotel and 1 logo per airline, stored on the server and served by URL. Uploads outside these limits are rejected with an error.

### GEN-09
- Module: Cross-cutting · Actors: Registered User · Depends on: ACC-04 · Complexity: Low
- Owner: M6 (reports)
- Requirement: The system shall allow a registered user to report a post, comment, review or itinerary with a reason, at most once per item.

### GEN-10
- Module: Cross-cutting · Actors: Admin · Depends on: GEN-09 · Complexity: Medium
- Owner: M6 (reports, hide/delete) + M1 (admin endpoints)
- Requirement: The system shall allow an admin to view the list of open reports and resolve each by dismissing it, hiding the content or deleting it, and to hide or delete any post, comment, review or itinerary directly. Hidden content is visible only to its author and admins.

### GEN-11
- Module: Cross-cutting · Actors: System · Depends on: FLT-22, HTL-18, PAY-01 · Complexity: Medium
- Owner: M2, M3 (booking lifecycles) + M4 (payment-driven transitions)
- Requirement: Flight bookings and hotel reservations shall follow the lifecycle Pending Payment -> Confirmed -> Completed, with Pending Payment -> Expired (hold timeout) and Confirmed -> Cancelled (user or provider cancellation) as the only other transitions.

### FLT-30
- Module: Flights · Actors: System · Depends on: FLT-03 · Complexity: Low
- Owner: M2
- Requirement: Flights shall have a status of Scheduled, Cancelled or Departed. A flight becomes Departed once its departure time has passed; only Scheduled flights are searchable, editable or bookable.

### ACC-18
- Module: Accounts & Admin · Actors: System · Depends on: ACC-04 · Complexity: Low
- Owner: M1
- Requirement: Admin accounts shall be created by seeding at setup; there is no admin self-registration.

### PAY-04
- Module: Payments & Policies · Actors: System · Depends on: None · Complexity: Low
- Owner: M2, M3, M4 (every price, payment and refund)
- Requirement: All flight and hotel prices, payments and refunds shall use a single platform currency.

### GEN-12
- Module: Cross-cutting · Actors: System · Depends on: None · Complexity: Low
- Owner: M6 (reference data seeding)
- Requirement: The system shall seed reference data at setup: airports, cities, countries and supported currencies.

### GEN-13
- Module: Cross-cutting · Actors: System · Depends on: None · Complexity: Medium
- Owner: ALL
- Requirement: All validation, business rules and authorisation shall be enforced by the backend regardless of frontend checks, and passwords shall be stored only as salted hashes.

### ACC-19
- Module: Cross-cutting · Actors: System · Depends on: ACC-04, ACC-06 · Complexity: Medium
- Owner: M1
- Requirement: The system shall not store authentication tokens or user credentials in localStorage, sessionStorage or any other JavaScript-accessible storage. Access and refresh tokens shall be issued as httpOnly, Secure, SameSite cookies, and the frontend shall obtain the current user from an /auth/me endpoint.

### GEN-14
- Module: Cross-cutting · Actors: System · Depends on: None · Complexity: Medium
- Owner: Frontend (Milestone 2)
- Requirement: The system shall provide a clear and organized information architecture, with logically grouped content, balanced spacing, correctly structured menus, and intuitive navigation. Users shall be able to return to previous pages or cancel actions where applicable without losing unrelated data.

### GEN-15
- Module: Cross-cutting · Actors: System · Depends on: None · Complexity: Medium
- Owner: Frontend (Milestone 2)
- Requirement: The system shall provide an intuitive, easy-to-learn interface with clearly visible actions, understandable labels, and efficient workflows that minimize unnecessary steps and user effort.

### GEN-16
- Module: Cross-cutting · Actors: System · Depends on: GEN-02, GEN-03, GEN-04 · Complexity: Medium
- Owner: Frontend (Milestone 2)
- Requirement: The system shall provide clear feedback for user actions, including loading, success, and error states. The interface shall be responsive across desktop, tablet, and mobile screen sizes, prevent common input errors, and provide understandable error messages and recovery options.

### GEN-17
- Module: Cross-cutting · Actors: System · Depends on: None · Complexity: Medium
- Owner: Frontend (Milestone 2)
- Requirement: The system shall maintain a consistent color palette, typography, spacing, alignment, and component styling across all pages. Menus, buttons, forms, tables, and other UI elements shall be visually consistent, properly aligned, and professionally designed.

## Bonus (optional) — 11 rows

### ACC-02
- Module: Accounts & Admin · Actors: System · Depends on: ACC-01, GEN-01-B · Complexity: Medium
- Owner: M1
- Requirement: The system shall send a verification link by email after registration and block booking until the email is verified.

### ACC-07
- Module: Accounts & Admin · Actors: Registered User (not logged in) · Depends on: ACC-01, GEN-01-B · Complexity: Medium
- Owner: M1
- Requirement: The system shall allow a user who forgot their password to request a reset link by email; the link expires after 30 minutes, is single-use, is invalidated by a newer request, and the response does not reveal whether the email exists.

### GEN-01-B
- Module: Cross-cutting · Actors: System · Depends on: GEN-01 · Complexity: Medium
- Owner: M4
- Requirement: The system shall also send the GEN-01 notifications (plus moderator invitations) by email via SMTP, using a test inbox in development.

### FLT-27
- Module: Flights · Actors: Registered User · Depends on: FLT-26, FLT-22, PAY-01, PAY-03 · Complexity: High
- Owner: M2
- Requirement: The system shall allow a registered user to change a Confirmed flight booking's date or flight (same route and cabin), paying any fare difference via Stripe or receiving a refund of a lower fare, subject to seat availability.

### FLT-28
- Module: Flights · Actors: Registered User · Depends on: FLT-11 · Complexity: High
- Owner: M2
- Requirement: The system shall allow seat selection.

### HTL-26
- Module: Hotels · Actors: Hotel Moderator · Depends on: HTL-23 · Complexity: Low
- Owner: M6 (reviews); M3 supplies moderator-to-hotel assignment
- Requirement: The system shall allow a hotel moderator to reply to a review.

### ITN-27
- Module: Itineraries · Actors: Registered User · Depends on: FLT-23, HTL-17, ITN-05 · Complexity: Medium
- Owner: M5
- Requirement: The system shall allow booked flights and hotels to be linked to itinerary days, feeding the budget.

### ITN-28
- Module: Itineraries · Actors: Registered User · Depends on: ITN-03 · Complexity: Medium
- Owner: M5
- Requirement: The system shall allow a user to export or print an itinerary as PDF.

### BLG-13
- Module: Blog · Actors: Registered User · Depends on: BLG-01, ITN-03 · Complexity: Low
- Owner: M6 (+ M5 itinerary lookup)
- Requirement: The system shall allow an author to attach an itinerary to a post.

### BON-01
- Module: Accounts & Admin · Actors: Admin · Depends on: ACC-17 · Complexity: Medium
- Owner: M1 (+ data from M2, M3, M4)
- Requirement: The system shall provide an admin analytics dashboard showing bookings and revenue per provider over a selected period.

### BON-02
- Module: Cross-cutting · Actors: Registered User · Depends on: HTL-11, ITN-21 · Complexity: Low
- Owner: Unassigned (M3 hotels + M5 itineraries); team decides
- Requirement: The system shall allow a registered user to save hotels and public itineraries to a favourites list and view it.
