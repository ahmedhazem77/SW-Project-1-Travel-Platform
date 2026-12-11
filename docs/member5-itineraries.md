# Member 5 — Itineraries and Flight Search

**Student:** Ahmed Alshafei (13007555)  
**Scope:** Milestone 1 backend, Milestone 2 frontend and cross-module integration

## 1. Backend — Milestone 1

The itineraries module is implemented using NestJS, TypeScript and MongoDB with Mongoose. It provides the functionality needed to plan a trip, manage its daily schedule and estimate its cost.

| Area | Functionality |
| --- | --- |
| Itinerary management | Create, retrieve, update and delete personal itineraries; manage ownership and public/private visibility. |
| Day management | Manage and reorder itinerary days, derive dates from the itinerary start date, validate city references and enforce the 60-day limit. |
| Activities | Manage daily activities, optional times and costs, and activity images subject to upload restrictions. |
| Budget | Record transport costs, aggregate itinerary expenses and provide daily and category-based budget breakdowns with currency conversion support. |
| Public itineraries | Discover public itineraries using search filters and pagination, view details and clone an itinerary into an independent copy with original-author attribution. |
| Provider search | Reuse the existing hotel and flight search services with itinerary-derived locations and travel dates. |

Owner-specific operations use the authenticated user's identity. Public discovery is kept separate from private itinerary access. Input validation and API documentation are handled through the backend DTOs and Swagger documentation.

## 2. Frontend — Milestone 2

The frontend uses Next.js, TypeScript, Tailwind CSS and shared UI components. Member 5 contributed to the common frontend foundation, the itinerary management interface and the standalone flight search page.

The itinerary interface includes personal itinerary management, creation and editing, day and activity management, transport costs, budget summaries, itinerary-based provider search and public itinerary discovery. It uses the existing backend APIs rather than duplicating business logic in the frontend.

The following routes were used during development:

| Route | Purpose |
| --- | --- |
| `/itineraries` | Personal itinerary management entry point. |
| `/itineraries/public/[id]` | Public itinerary details and cloning flow. |
| `/flights` | Standalone flight search. |

Flight search is also accessible through the itinerary planning workflow. The standalone search results hand off to the flight booking flow using the flight identifier and applicable search parameters. Booking implementation and payment processing remain separate from Member 5's flight search responsibility.

## 3. Integration

- Authentication and authorization are integrated with the shared account module.
- Hotel and flight searches reuse the corresponding provider modules.
- Reference data and shared media functionality are used through the relevant backend integrations.
- Frontend API calls follow the existing backend request and response contracts.
- Additional backend integration work included investigating authentication and persistence test failures and assisting with the flight refund integration.

## 4. Verification

Development checks included backend builds, linting, itinerary service and persistence tests, authentication and integration tests, Swagger auditing, frontend TypeScript checks and production builds. Local browser checks were used to exercise itinerary editing and review responsive behaviour.

To repeat the standard checks from the repository root, install the dependencies and configure the environment as described in the project setup instructions, then run:

```sh
cd backend
npm run build
npm run lint
npm test
```

```sh
cd frontend
npx tsc --noEmit
npm run lint
npm run build
```

Build and static checks do not replace browser-based verification of the integrated workflows. The AI assistance used throughout development is documented separately in the repository's `AI_PROMPTS.txt`.
