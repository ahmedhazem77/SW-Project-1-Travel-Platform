# Travel Platform Frontend

Next.js and TypeScript frontend for the SW Project I
Travel Planning and Booking Platform.

## Setup

Copy .env.example to .env.local and configure:

- BACKEND_URL=http://localhost:4000
- NEXT_PUBLIC_PLATFORM_CURRENCY=EGP
- NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY

The publishable key must belong to the same Stripe test
account as the backend secret key.

## Development

```shell
npm ci
npm run dev -- --port 3000
```

Open http://localhost:3000.

## Validation

```shell
npm run lint
npx tsc --noEmit
npm run build
```

## Production

```shell
npm run start -- --port 3000
```

## Rendering

The application uses Next.js Cache Components and Partial
Prerendering, combining cached public content with dynamic
server-rendered content and interactive client components.

See ../README.md for the complete application setup and
../backend/README.md for backend configuration.
