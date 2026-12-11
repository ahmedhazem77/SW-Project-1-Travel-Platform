# SW Project 1 — Travel Planning and Booking Platform

German International University
Software Project I — Winter 2026

## Tech Stack
- Backend: NestJS (TypeScript)
- Frontend: Next.js
- Database: MongoDB Atlas
- Payments: Stripe (Test Mode)
- Currency Conversion: FXRatesAPI

## Team
6 Members

## Milestones
- Milestone 1: Backend & API — November 20, 2026
- Milestone 2: Frontend & Integration — December 11, 2026

## Running the Application

### Prerequisites

- Node.js and npm
- MongoDB Atlas connection
- Matching Stripe test API keys
- Mailpit for local email testing
- Stripe CLI for webhook forwarding

### Backend

Open a terminal in backend/:

```shell
npm ci
npm run start:dev
```

Configure backend/.env using backend/.env.example before startup.
The backend runs at http://localhost:4000.

See backend/README.md for database setup, reference data,
administrator seeding and Mailpit configuration.

### Frontend

Open a separate terminal in frontend/:

```shell
npm ci
npm run dev -- --port 3000
```

Configure frontend/.env.local using frontend/.env.example.

The frontend runs at http://localhost:3000 and forwards
API requests to the backend on port 4000.

### Evaluation Configuration

- PLATFORM_CURRENCY=EGP
- NEXT_PUBLIC_PLATFORM_CURRENCY=EGP
- Stripe test mode only
- Mailpit inbox: http://localhost:8025

Use an evaluation database containing consistently seeded EGP
prices. Do not reinterpret existing USD payment records.

For local webhook forwarding, configure Stripe CLI with
the authorized test account and run:

```shell
stripe listen --all-snapshot --forward-to http://localhost:4000/api/payments/webhook
```

Set STRIPE_WEBHOOK_SECRET to the signing secret printed by
Stripe CLI and restart the backend.

Never commit actual environment files or secret API keys.

### Production Build

From frontend/:

```shell
npm run build
npm run start -- --port 3000
```

### Application Routes

| Area | Routes |
| --- | --- |
| Accounts | `/login`, `/register`, `/account/profile`, `/account/password` |
| Flights | `/flights`, `/flights/[id]`, `/flights/book`, `/flights/bookings` |
| Hotels | `/hotels`, `/hotels/[id]`, `/hotels/bookings` |
| Payments | `/checkout/[type]/[bookingId]` |
| Itineraries | `/itineraries`, `/itineraries/public` |
| Blog | `/blog`, `/blog/my`, `/blog/new` |
| Airline moderator | `/airline/dashboard`, `/airline/flights`, `/airline/policies` |
| Hotel moderator | `/hotel/dashboard`, `/hotel/rooms`, `/hotel/calendar`, `/hotel/reservations`, `/hotel/policies` |
| Admin | `/admin/accounts`, `/admin/moderators/new`, `/admin/providers`, `/admin/bookings`, `/admin/reports`, `/admin/audit-logs` |
