# Project description (Milestone audit reference)

Source: `GIU_2617_70_35615_2026-11-03T10_05_28.pdf`, Software Project I, Winter 2026, Travel Planning and Booking Platform. Rule text below is verbatim from the PDF, trimmed to what a backend audit needs. Section numbers match the PDF. Sections marked *Milestone 2* are out of scope for a Milestone 1 audit. The **Owner** column in the endpoint tables is the team's attribution from AGENTS.md, not part of the PDF.

The PDF defers to the workbook: "The Excel sheet is considered an integral and authoritative part of this project description." and "The official Excel requirements sheet remains the authoritative source for individual functional requirements." When they disagree, the workbook (`requirements.md`) wins.

## 1.1 Technology stack and MVC

- Model: MongoDB Atlas and NestJS. "NestJS schemas/models represent domain entities, while services implement business logic, validation, and database operations."
- Controller: NestJS. "NestJS controllers receive HTTP requests, validate incoming data through the application's validation mechanisms, invoke the appropriate services, and return REST API responses."
- View: Next.js (*Milestone 2*).
- "Backend functionality must be organized into feature-based modules, such as Authentication, Flights, Hotels, Payments, Itineraries, Blog, and Administration."

## 2 Requirements traceability

- "Each requirement has a unique identifier, such as ACC-01, FLT-11, HTL-16, PAY-01, ITN-21, and BLG-01. These identifiers should be referenced in relevant GitHub issues, pull requests, commit messages, and API documentation to maintain traceability."
- "Teams must prioritize mandatory requirements. Optional features must not replace required functionality."

## 4 Actors

| Actor | Responsibilities |
| --- | --- |
| Guest | Unauthenticated; may search flights and hotels, inspect available options, browse public blog posts and itineraries. Restricted actions require authentication. |
| Registered User | Manages a profile, books flights and hotels, manages bookings, creates itineraries and budgets, publishes or clones public itineraries, creates blog posts, comments, likes, submits eligible hotel reviews, reports inappropriate content. |
| Administrator | Manages platform accounts, creates moderator accounts, suspends/reactivates users and moderators, inspects bookings, handles reports, moderates content, reviews audit logs. |
| Airline Moderator | Manages exactly one assigned airline: profile, flights, cabin inventory, prices, baggage rules, cancellation policies, booking information. |
| Hotel Moderator | Manages exactly one assigned hotel: profile, rooms, availability, prices, policies, reservations. |
| System / Automated Services | Payment confirmation, inventory-hold expiry, notifications, exchange-rate retrieval, booking-state updates, audit logging. |

## 5 Core domain entities

"Embedded documents may be used for bounded, parent-owned data, while references may be used for shared or independently changing data."

| Domain | Entities and relationships |
| --- | --- |
| Accounts and Roles | User Account, Moderator Assignment. Users store authentication credentials, profile information, roles, preferences, and account status. Moderator assignments restrict management to one provider. |
| Flights | Airline, Airport, Flight, Cabin Inventory, Airline Policy. Each flight belongs to an airline, references departure and arrival airports, and contains cabin capacity, pricing, status, and applicable policies. |
| Flight Bookings | Flight Booking, Passenger. Bookings belong to users and contain selected flights, passengers, baggage, agreed prices, booking references, payment information, and booking states. |
| Hotels | Hotel, Room, Room Availability, Hotel Policy. Hotels contain individually bookable rooms with occupancy, pricing, availability, blocked dates, and provider policies. |
| Hotel Bookings | Hotel Booking, Review. Reservations belong to users, reference selected rooms and stay dates, and record booking/payment states. Eligible completed reservations may receive reviews. |
| Payments | Payment, Refund. Payment and refund records reference bookings and store amounts, transaction identifiers, states, timestamps, and applicable policy information. |
| Itineraries | Itinerary, Itinerary Day, Activity, Budget Entry, Transport Cost, Exchange Rate. Itineraries contain ordered days, cities, activities, budget information, and transport costs. Public clones preserve attribution. |
| Community | Blog Post, Comment, Like, Tag. Posts belong to authors and support draft/published states, comments, likes, searchable tags, and media. |

## 5.1 Reference data and seeding

- "all teams must initialize their MongoDB database using the provided reference datasets for countries, cities, airports, and attractions."
- "Each airport includes its IANA time zone in Airports.csv, and the supported currencies are the currency codes listed in the Countries.csv"
- "The provided datasets will be used during the final project evaluation. Therefore, all teams must ensure that their application supports the same reference records and identifiers."

## 6 Functional scope

"The official requirements sheet defines the exact business rules, limits, and acceptance criteria."

### 6.1 Accounts and administration (M1)

- Registration, authentication, logout, password changes, profile management, account deactivation.
- "Account email addresses must be unique. Authentication must enforce the required password rules, failed-login lockout, session expiry, and account status."
- "Role-based authorization is mandatory. Users must not access another user's private bookings or itineraries."
- "Airline and hotel moderators may manage only their assigned provider."
- "Administrators create moderator accounts, manage account status, inspect platform bookings, and moderate reported content."
- "Administrator accounts must be seeded; administrator self-registration is not permitted."
- "Admin-assisted password reset is mandatory. Email verification and email-based forgotten-password recovery are optional bonus features."

### 6.2 Flights (M2)

- Airline moderators manage "airline profiles, flights, cabin categories, prices, baggage allowances, extra-baggage rules, cancellation policies, schedule modifications, and flight cancellations."
- Guests and users search "one-way and round-trip flights by route, travel dates, passenger types/counts, and cabin class." Results "must support the required filtering and sorting options."
- Users "enter passenger and baggage details, review the booking summary, accept applicable policies, and proceed to payment."
- "Flight inventory must be protected through concurrency-safe temporary holds. Holds expire after the period specified in the requirements sheet, releasing unused inventory."
- "After successful payment verification, the booking becomes confirmed and receives a unique reference and e-ticket."
- "Users can inspect their bookings and cancel eligible reservations according to airline policies."
- Bonus: flight booking changes, seat selection.

### 6.3 Hotels (M3)

- Hotel moderators manage "hotel profiles, individually bookable rooms, availability, pricing, blocked dates, check-in/check-out times, cancellation policies, and reservations."
- Search "by destination, dates, and guest count, with filtering and sorting."
- Users "select one or more rooms in the same hotel, review the total price and policies, and proceed to payment."
- "The backend must protect room inventory against concurrent reservations and overlapping bookings. When multiple rooms are selected, the reservation must be handled consistently as one operation."
- "Users can inspect and cancel eligible reservations."
- Reviews after a completed stay per the workbook's eligibility rules (review endpoints: M6). Bonus: moderator replies.

### 6.4 Payments and refunds (M4)

- "Flight and hotel payments must use Stripe test mode."
- "The backend must verify payment outcomes before confirming bookings."
- "Provider policies must be displayed and accepted before payment, and acceptance must be recorded."
- "Failed or expired payments must leave bookings unconfirmed and release inventory when required."
- "Cancellation and refund calculations must follow the policy applicable to the booking."
- "Users must be able to inspect payment and refund status."
- "The application must not store raw card information."

### 6.5 Itinerary planning and budgeting (M5)

- Itineraries contain "titles, countries, start dates, ordered days, cities, activities, images, and budget entries."
- "Itinerary dates are derived from the start date and the order of days."
- "Adding, deleting, or reordering days must update day numbering, dates, city grouping, and budget calculations consistently."
- "Budget entries cover food, accommodation, local transportation, and activities, with separate intercity transportation costs."
- "Students must integrate FXRatesAPI through the NestJS backend to retrieve exchange rates and convert itinerary budget amounts into the user's selected display currency."
- "The system must handle invalid currency codes, unavailable exchange rates, and API request failures. API credentials, if required, must be stored securely and must not be exposed to the frontend."
- "Private itineraries are accessible only to their owners." Public ones "can be searched and viewed by others." Clone gives "an independent private copy that preserves attribution."
- "Flight and hotel searches must be reusable from the itinerary context where required."
- Bonus: attaching confirmed bookings, PDF export.

### 6.6 Blog and community (M6)

- Posts in Draft or Published status. "Published posts are publicly accessible and support searching, tags, author pages, comments, and likes."
- "Authors may edit or delete their own posts. Users may manage their own comments."
- "A user may like a particular post at most once."
- "Users may report supported content. Administrators review reports and may dismiss them, hide content, or delete inappropriate content."
- "Important moderation actions must be auditable."

### 6.7 Shared system behavior (everyone)

- "server-side validation and consistent error responses;"
- "filtering, sorting, and pagination;"
- "appropriate image-upload validation;"
- "mandatory in-app notifications;"
- "administrative audit logging;"
- "correct handling of airport time zones;"
- "confirmation before destructive actions;" (dialog is *Milestone 2*; backend part only where a confirm step exists)
- "meaningful loading, error, and empty states." (*Milestone 2* UI; backend returns empty lists, not errors)
- Email notifications are bonus.

## 7.1 Milestone 1: Backend & API (deadline 20/11)

By the end of Milestone 1 teams must:

- design and implement MongoDB schemas;
- organize backend functionality into NestJS modules, controllers, services, and models;
- implement authentication and authorization;
- implement the required REST API;
- enforce booking and inventory consistency;
- implement payment, cancellation, and refund business logic;
- implement itinerary, blog, and moderation logic;
- provide server-side validation and error handling;
- document and demonstrate APIs through Swagger UI.

"A frontend is not required for Milestone 1."

## 8 Required backend API

"Students may introduce additional endpoints when justified. Endpoint names may differ slightly, provided the API remains RESTful, consistent, documented, and capable of satisfying the official requirements. Endpoints corresponding to optional features are marked Optional."

Section rules:

- 8.1: "Authentication must enforce session expiry, account suspension, ownership, and role-based authorization. Authentication tokens must not be stored in browser-accessible localStorage or sessionStorage. Use secure httpOnly cookies."
- 8.2: ":type is hotel or airline. Deactivating a provider is separate from suspending its moderator account: a deactivated hotel or airline is hidden from search and cannot be booked, while its existing Confirmed bookings remain valid. Affected parties must receive an in-app notification."
- 8.3: "Flight search must support the required one-way and round-trip parameters, passenger counts/types, cabin classes, price filtering, and sorting."
- 8.4: "The backend must ensure that concurrent booking requests cannot reserve more seats than the available inventory. Inventory holds must expire and release capacity according to the official requirements."
- 8.6: "Hotel bookings must be concurrency-safe. The system must prevent overlapping reservations from consuming the same room inventory."
- 8.7: "Policy acceptance must be stored with a timestamp. The backend must not confirm a booking before successful payment verification."
- 8.8: "Private itinerary endpoints must enforce ownership checks. Client-side route protection alone is insufficient."
- 8.10: "The backend must also implement the required operations for content reporting, media uploads, notifications, exchange-rate retrieval, and administrative audit records. These services may expose additional REST endpoints as needed."

## 8 Endpoint tables

### 8.1 Authentication and Accounts

| Method | Endpoint | Requirement | Owner |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | ACC-01 | M1 |
| GET | `/api/auth/verify-email` | ACC-02 (Optional) | M1 |
| POST | `/api/auth/login` | ACC-04, ACC-05 | M1 |
| POST | `/api/auth/logout` | ACC-06 | M1 |
| POST | `/api/auth/forgot-password` | ACC-07 (Optional) | M1 |
| POST | `/api/auth/reset-password` | ACC-07 (Optional) | M1 |
| POST | `/api/admin/users/:id/reset-password` | ACC-07a | M1 |
| PATCH | `/api/auth/change-password` | ACC-08 | M1 |
| GET | `/api/auth/me` | ACC-04, ACC-19 | M1 |
| GET | `/api/users/me` | ACC-11 | M1 |
| PATCH | `/api/users/me` | ACC-09 | M1 |
| DELETE | `/api/users/me` | ACC-12 | M1 |

### 8.2 Administration

| Method | Endpoint | Requirement | Owner |
| --- | --- | --- | --- |
| POST | `/api/admin/moderators` | ACC-13 | M1 |
| GET | `/api/admin/accounts` | ACC-14 | M1 |
| PATCH | `/api/admin/accounts/:id/suspend` | ACC-15, ACC-16 | M1 |
| PATCH | `/api/admin/accounts/:id/reactivate` | ACC-15, ACC-16 | M1 |
| PATCH | `/api/admin/providers/:type/:id/deactivate` | ACC-15 | M1 endpoint; provider state in M2 (airline) / M3 (hotel) |
| PATCH | `/api/admin/providers/:type/:id/reactivate` | ACC-15 | M1 endpoint; provider state in M2 (airline) / M3 (hotel) |
| GET | `/api/admin/bookings` | ACC-17 | M1 endpoint; booking data from M2 + M3 |
| GET | `/api/admin/reports` | GEN-09, GEN-10 | M1 endpoint; report data/actions from M6 |
| PATCH | `/api/admin/reports/:id` | GEN-10 | M1 endpoint; report resolution from M6 |
| DELETE | `/api/admin/content/:type/:id` | GEN-10 | M1 endpoint; content hide/delete from M6 (blog/comments/reviews) |
| GET | `/api/admin/audit-logs` | GEN-07 | M1 |

### 8.3 Airlines, Flights, and Flight Inventory

| Method | Endpoint | Requirement | Owner |
| --- | --- | --- | --- |
| POST | `/api/airlines` | FLT-01 | M2 |
| GET | `/api/airlines/:id` | FLT-01 | M2 |
| PATCH | `/api/airlines/:id` | FLT-01 | M2 |
| GET | `/api/airports` | FLT-02 | M2 endpoint; airport data from M6 reference |
| POST | `/api/flights` | FLT-03 | M2 |
| GET | `/api/flights/search` | FLT-11, FLT-12, FLT-15 | M2 |
| GET | `/api/flights/:id` | FLT-17 | M2 |
| PATCH | `/api/flights/:id` | FLT-05 | M2 |
| POST | `/api/flights/:id/cancel` | FLT-06 | M2 |
| POST | `/api/flights/:id/cabins` | FLT-04 | M2 |
| PATCH | `/api/flights/:id/cabins/:cabinId` | FLT-04, FLT-05 | M2 |
| PUT | `/api/airlines/:id/baggage-policy` | FLT-04, FLT-08 | M2 |
| PUT | `/api/airlines/:id/cancellation-policy` | FLT-09 | M2 |
| GET | `/api/flights/:id/bookings` | FLT-29 | M2 |
| GET | `/api/flights/:id/passengers/export` | FLT-29 | M2 |

### 8.4 Flight Booking

| Method | Endpoint | Requirement | Owner |
| --- | --- | --- | --- |
| POST | `/api/flight-bookings/hold` | FLT-22 | M2 |
| POST | `/api/flight-bookings` | FLT-19, FLT-21 | M2 |
| GET | `/api/flight-bookings` | FLT-25 | M2 |
| GET | `/api/flight-bookings/:id` | FLT-25 | M2 |
| POST | `/api/flight-bookings/:id/cancel` | FLT-26 | M2 |
| PATCH | `/api/flight-bookings/:id/change-flight` | FLT-27 (Optional) | M2 |
| GET | `/api/flight-bookings/:id/e-ticket` | FLT-23 | M2 + M6 (`tickets` module renders the e-ticket) |
| PATCH | `/api/flight-bookings/:id/seat` | FLT-28 (Optional) | M2 |

### 8.5 Hotels and Rooms

| Method | Endpoint | Requirement | Owner |
| --- | --- | --- | --- |
| POST | `/api/hotels` | HTL-01 | M3 |
| GET | `/api/hotels/search` | HTL-11, HTL-12 | M3 |
| GET | `/api/hotels/:id` | HTL-02 | M3 |
| PATCH | `/api/hotels/:id` | HTL-01 | M3 |
| POST | `/api/hotels/:id/rooms` | HTL-03 | M3 |
| PATCH | `/api/hotels/:id/rooms/:roomId` | HTL-05 | M3 |
| DELETE | `/api/hotels/:id/rooms/:roomId` | HTL-06 | M3 |
| GET | `/api/hotels/:id/rooms/available` | HTL-15 | M3 |
| POST | `/api/hotels/:id/rooms/:roomId/availability` | HTL-04 | M3 |
| PATCH | `/api/hotels/:id/rooms/:roomId/availability` | HTL-05, HTL-06 | M3 |
| GET | `/api/hotels/:id/availability` | HTL-08 | M3 |
| PUT | `/api/hotels/:id/policies` | HTL-09, HTL-10 | M3 |
| GET | `/api/hotels/:id/reservations` | HTL-22 | M3 |

### 8.6 Hotel Booking and Reviews

| Method | Endpoint | Requirement | Owner |
| --- | --- | --- | --- |
| POST | `/api/hotel-bookings` | HTL-16, HTL-18 | M3 |
| GET | `/api/hotel-bookings` | HTL-20 | M3 |
| GET | `/api/hotel-bookings/:id` | HTL-20 | M3 |
| POST | `/api/hotel-bookings/:id/cancel` | HTL-21 | M3 |
| POST | `/api/hotel-bookings/:id/review` | HTL-23 | M6 (`reviews` controller); eligibility from M3 |
| PATCH | `/api/reviews/:id` | HTL-23 | M6 |
| DELETE | `/api/reviews/:id` | HTL-23 | M6 |
| GET | `/api/hotels/:id/reviews` | HTL-24 | M6 |
| POST | `/api/reviews/:id/reply` | HTL-26 (Optional) | M6 (bonus); moderator assignment from M3 |

### 8.7 Payments and Refunds

| Method | Endpoint | Requirement | Owner |
| --- | --- | --- | --- |
| GET | `/api/bookings/:type/:id/policies` | PAY-02 | M4 |
| POST | `/api/bookings/:type/:id/accept-policies` | PAY-02 | M4 |
| POST | `/api/payments` | PAY-01 | M4 |
| POST | `/api/payments/:id/retry` | PAY-01 | M4 |
| GET | `/api/payments/:id` | PAY-01 | M4 |
| POST | `/api/payments/webhook` | PAY-01 | M4 |
| GET | `/api/refunds/:id` | PAY-03 | M4 |

### 8.8 Itineraries

| Method | Endpoint | Requirement | Owner |
| --- | --- | --- | --- |
| POST | `/api/itineraries` | ITN-01 | M5 |
| GET | `/api/itineraries` | ITN-03 | M5 |
| GET | `/api/itineraries/:id` | ITN-03 | M5 |
| PATCH | `/api/itineraries/:id` | ITN-01, ITN-20 | M5 |
| DELETE | `/api/itineraries/:id` | ITN-01 | M5 |
| POST | `/api/itineraries/:id/days` | ITN-05 | M5 |
| PATCH | `/api/itineraries/:id/days/:dayId` | ITN-05 | M5 |
| DELETE | `/api/itineraries/:id/days/:dayId` | ITN-07 | M5 |
| PATCH | `/api/itineraries/:id/days/reorder` | ITN-08 | M5 |
| POST | `/api/itineraries/:id/days/:dayId/activities` | ITN-10 | M5 |
| PATCH | `/api/activities/:id` | ITN-10 | M5 |
| DELETE | `/api/activities/:id` | ITN-10 | M5 |
| POST | `/api/activities/:id/images` | ITN-12, GEN-08 | M5 |
| DELETE | `/api/activities/:id/images/:imageId` | ITN-12 | M5 |
| POST | `/api/itineraries/:id/days/:dayId/budgets` | ITN-14 | M5 |
| PATCH | `/api/budgets/:id` | ITN-14 | M5 |
| DELETE | `/api/budgets/:id` | ITN-14 | M5 |
| POST | `/api/itineraries/:id/transport-costs` | ITN-16 | M5 |
| PATCH | `/api/transport-costs/:id` | ITN-16 | M5 |
| DELETE | `/api/transport-costs/:id` | ITN-16 | M5 |
| GET | `/api/itineraries/:id/budget-summary` | ITN-14, ITN-18 | M5 |
| GET | `/api/itineraries/public/search` | ITN-20, ITN-21 | M5 |
| GET | `/api/itineraries/public/:id` | ITN-21 | M5 |
| POST | `/api/itineraries/:id/clone` | ITN-21 | M5 |
| GET | `/api/itineraries/:id/hotels` | ITN-25 | M5 |
| GET | `/api/itineraries/:id/flights` | ITN-26 | M5 |
| POST | `/api/itineraries/:id/bookings` | ITN-27 (Optional) | M5 |
| GET | `/api/itineraries/:id/pdf` | ITN-28 (Optional) | M5 |

### 8.9 Blog

| Method | Endpoint | Requirement | Owner |
| --- | --- | --- | --- |
| POST | `/api/posts` | BLG-01 | M6 |
| GET | `/api/posts` | BLG-02, BLG-09 | M6 |
| GET | `/api/posts/:id` | BLG-02 | M6 |
| GET | `/api/posts/mine` | BLG-03 | M6 |
| PATCH | `/api/posts/:id` | BLG-04, BLG-08 | M6 |
| DELETE | `/api/posts/:id` | BLG-04 | M6 |
| POST | `/api/posts/:id/comments` | BLG-05 | M6 |
| PATCH | `/api/comments/:id` | BLG-07 | M6 |
| DELETE | `/api/comments/:id` | BLG-07 | M6 |
| POST | `/api/posts/:id/like` | BLG-06 | M6 |
| DELETE | `/api/posts/:id/like` | BLG-06 | M6 |
| POST | `/api/posts/:id/images` | BLG-10, GEN-08 | M6 (blog + media) |
| DELETE | `/api/posts/:id/images/:imageId` | BLG-10 | M6 |
| GET | `/api/tags/:tag/posts` | BLG-08 | M6 |
| GET | `/api/authors/:id` | BLG-12 | M6 |
| PATCH | `/api/posts/:id/itinerary` | BLG-13 (Optional) | M6 |
## 8.11 MongoDB setup

- One shared MongoDB Atlas database; each member keeps `MONGODB_URI=<team-mongodb-atlas-connection-string>` in a local `.env`.
- "The .env file must be added to .gitignore."
- "Teams should include an .env.example documenting required environment variable names without exposing credentials."

## 9 Next.js rendering (*Milestone 2*)

Out of scope for a Milestone 1 audit.

## 10 Git and GitHub workflow

- 10.2: "main: stable milestone/release versions." "develop: integration branch for completed work." "Students must not develop features directly on main."
- 10.3: branches from latest `develop`: `feature/<requirement-id>-<description>`, `fix/<requirement-id>-<description>`, `refactor/<description>`, `docs/<description>`.
- 10.4: PRs go `feature/... ---> develop`; at release `develop ---> main`.
- 10.5: each PR should "have a meaningful title and description; reference relevant requirement IDs; contain only related changes; avoid committing secrets or environment files; be reviewed by the team leader; resolve important review comments before merging."
- 10.6: Conventional Commits recommended (`feat(auth): ...`, `fix(hotels): ...`); avoid "update", "changes", "final", "fix".
- 10.7: "Students must regularly synchronize their branches with develop." "Git history must demonstrate meaningful contributions throughout the project."

## 11 AI usage

- "Each repository must contain: AI_PROMPTS.txt". "Students must record prompts that materially contributed to the submitted project."
- Entry fields: Date, Student, Tool, Related Requirement, Prompt, How the output was used.
- "Sensitive information, passwords, tokens, and credentials must not be shared with AI tools." "Failure to disclose substantial AI-assisted work may violate submission regulations."

## 12 Bonus

Listed in the workbook's Bonus sheet. "Bonus features must not replace mandatory requirements." Neither document assigns marks to any item. Cloud deployment (7.3) is also an optional bonus and is judged only on the deployed version.

## 13.1 Milestone 1 deliverables

- fully implemented NestJS backend;
- MongoDB Atlas integration;
- documented REST API using Swagger;
- README with setup instructions;
- updated AI_PROMPTS.txt;
- Git history showing team contributions.

"The backend will be evaluated through Swagger UI."

## 14 Important notes

- "Security, validation, and authorization must be implemented on the backend, even when frontend validation exists."
- "Students must understand and justify major architectural and implementation decisions during project discussions."
- "GitHub history and the AI prompt log form part of the submitted project material."
