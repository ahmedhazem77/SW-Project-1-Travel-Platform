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

## Frontend (Milestone 2)

Next.js app in `frontend/`. It forwards `/api/*` to the NestJS backend and keeps the session in httpOnly cookies.

```shell
cd backend && npm install && npm run start:dev     # http://localhost:3000
cd frontend && npm install
cp .env.example .env.local                          # set BACKEND_URL and the Stripe test publishable key
npm run dev -- -p 3001                              # http://localhost:3001
```

Set `BACKEND_URL` to the backend address. Seed an admin and reference data first (see backend setup).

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
