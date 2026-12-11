# Member 6: Blog, community, reviews, e-ticket PDF, media, reference data

How to configure, seed and test the Member 6 parts of the backend, and every rule value they use.
Endpoint-by-endpoint status (and what each one waits on): [integration/member6-status.md](integration/member6-status.md).

## Environment variables

Set in `backend/.env` (never committed; copy `backend/.env.example`). Names only:

| Variable | Required | Default | Used for |
|---|---|---|---|
| `MONGODB_URI` | yes | none | Shared with the whole app |
| `UPLOADS_DIR` | no | `uploads` (relative to `backend/`, git-ignored) | Where uploaded images are stored |
| `REFERENCE_DATA_DIR` | no | `data/reference` (relative to `backend/`) | Where the seed reads the official CSVs |

## Seeding reference data

```bash
cd backend
npm run seed:reference
```

- **Input:** the 4 official CSVs from `backend/data/reference/` (8 rows each).
- **Order:** countries → cities → airports → attractions, so every parent exists before its children are linked.
- **Re-runnable:** every record is upserted by its official code (unique index), so a second run prints `inserted 0, updated 0`. A record's `_id` **never changes**, which keeps references from other modules valid.
- **Bad rows:** skipped and logged with their line number and reason. That includes a city whose country, or an attraction whose city, isn't seeded. An airport whose city or country is unknown still loads, with a warning. The run fails (exit code 1) only if a file is missing or unreadable.
- **Admin accounts:** seeded by Member 1's own script.

| Model (collection) | Fields | Official code | Linked to |
|---|---|---|---|
| `Country` (`countries`) | `code`, `name`, `currency` | `code` = CSV `code`, e.g. `EG` | — |
| `City` (`cities`) | `code`, `name`, `countryCode`, `country` | `code` = CSV `city_id`, e.g. `cairo` | `country` (ObjectId → `Country`) and `countryCode` |
| `Attraction` (`attractions`) | `code`, `name`, `cityCode`, `city` | `code` = CSV `attraction_id`, e.g. `att-1` | `city` (ObjectId → `City`) and `cityCode` |
| `Airport` (`airports`) | `iataCode`, `name`, `city`, `country`, `timezone` | `iataCode`, e.g. `CAI` | `city` slug and `country` code (Member 2's agreed fields) |

Schemas are in `backend/src/reference/schemas/`. Import `ReferenceModule` to use the `Country`, `City` and `Attraction` models (for example, with `populate`).

## Reference data endpoints

Public and read-only. Lists are paginated (`page`, `limit` up to 50), searchable with `q` (name or code), and sorted by name. Each item has its ObjectId `id` (use it in references such as `cityId`) and its official `code`.

| Endpoint | Filters | Each item |
|---|---|---|
| `GET /api/countries` | `q` | `id, code, name, currency` |
| `GET /api/cities` | `q`, `country` (e.g. `EG`) | `id, code, name, country { id, code, name }` |
| `GET /api/attractions` | `q`, `city` (e.g. `cairo`) | `id, code, name, city { id, code, name }` |
| `GET /api/currencies` | — | `code, countries[]`, e.g. `{ code: 'EUR', countries: ['DE', 'FR'] }` |

## Supported currencies

The supported currencies are the distinct `currency` values of Countries.csv: **AED, EGP, EUR, GBP, JPY, SAR, USD** (France and Germany share EUR). Two ways to check one:

- **In a service:** `CurrencyService.isSupportedCurrency(code)` (`backend/src/reference/currency.service.ts`, exported by `ReferenceModule`). It reads the seeded countries and ignores case and spaces. `supportedCurrencies()` returns the list. `currency(code)` returns `{ code, minorUnitDigits }` (see the HOTEL_REFERENCE binding below).
- **In a DTO:** `@IsIn(SUPPORTED_CURRENCIES)` from `backend/src/reference/currency.ts`, after a `@Transform` that trims and uppercases the value. A test fails if this constant ever differs from Countries.csv.

## City/country lookup (for other modules)

`ReferenceLookupService` (`backend/src/reference/reference-lookup.service.ts`), exported by `ReferenceModule`. Read-only: it reads the `cities` and `countries` collections with at most one query each and never writes. Other modules use it instead of querying those collections.

**Input.** `cityId` and `countryId` are each a `ReferenceId`, either a 24-hex string or a mongoose `Types.ObjectId`. `validateDestination` takes ObjectIds only, to match Member 3's port.

| Method | Returns |
|---|---|
| `lookupCityInCountry(cityId, countryId): Promise<CityCountryResult>` | Never throws on bad input. `{ ok: true, city: { id, code, name }, country: { id, code, name, currency } }` or `{ ok: false, reason }` |
| `assertCityInCountry(cityId, countryId): Promise<{ city, country }>` | The match, or `400 BadRequestException` with the message below |
| `validateDestination(cityId: Types.ObjectId, countryId: Types.ObjectId): Promise<void>` | Member 3's `ReferencePort.validateDestination`. Resolves on a match, otherwise the same 400 |

| Case | `reason` | 400 message |
|---|---|---|
| City is in the country (e.g. Cairo + Egypt) | `ok: true` | — |
| Either id is not a 24-hex string or ObjectId | `invalid_id` | `cityId and countryId must be valid ObjectIds` |
| No city with that id | `city_not_found` | `City not found` |
| No country with that id | `country_not_found` | `Country not found` |
| Both exist, but the city belongs to another country (e.g. Paris + Egypt) | `city_not_in_country` | `City does not belong to the selected country` |

When both the city and the country are missing, the reason is `city_not_found`.

### HOTEL_REFERENCE binding (Member 3)

Member 3's `ReferencePort` has two methods, both provided by `ReferenceModule`:

- `validateDestination(cityId: Types.ObjectId, countryId: Types.ObjectId): Promise<void>` on `ReferenceLookupService` (above).
- `currency(code: unknown): Promise<{ code: string; minorUnitDigits: number }>` on `CurrencyService`. Case and surrounding spaces are ignored. Minor-unit digits come from the fixed ISO 4217 table `CURRENCY_MINOR_UNITS` in `backend/src/reference/currency.ts`: AED 2, EGP 2, EUR 2, GBP 2, **JPY 0**, SAR 2, USD 2. The CSVs are unchanged.

| `currency(code)` input | Result |
|---|---|
| `'EGP'`, `'egp'`, `' egp '` | `{ code: 'EGP', minorUnitDigits: 2 }` |
| `'JPY'` | `{ code: 'JPY', minorUnitDigits: 0 }` |
| Not 3 letters, or not a string | 400 `Currency must be a 3-letter ISO 4217 code` |
| 3 letters, but no seeded country uses it or no table entry (e.g. `CHF`) | 400 `Currency CHF is not supported` |

A test fails if a currency used by a seeded country has no entry in the table.

Binding in `hotel-dependencies.module.ts` (Member 3's file):

```ts
import { ReferenceModule } from '../reference/reference.module';
import { ReferenceLookupService } from '../reference/reference-lookup.service';
import { CurrencyService } from '../reference/currency.service';

imports: [ReviewsReadModule, ReferenceModule],
providers: [
  {
    provide: HOTEL_REFERENCE,
    inject: [ReferenceLookupService, CurrencyService],
    useFactory: (lookup: ReferenceLookupService, currencies: CurrencyService): ReferencePort => ({
      validateDestination: (cityId, countryId) => lookup.validateDestination(cityId, countryId),
      currency: (code) => currencies.currency(code),
    }),
  },
],
```

Remove `HOTEL_REFERENCE` from the `ports` list that is bound to `null`.

## Image uploads

- Stored under `UPLOADS_DIR` with random file names and served at `GET /api/media/{filename}`. The URL in each post's `images[].url` opens in a browser.
- One reusable service for every module: import `MediaModule`, inject `MediaService` (`saveImages(files, ownerId?)`, `deleteImage(s)`), and use the `@ImageUpload(field, maxCount)` decorator for the Swagger form. See `backend/src/media/`.
- Every stored file gets a record in `media_assets` (`ownerId`, `filename`, `url`, `mimeType`, `size`, `uploadedAt`, `deletedAt`). Deleting an image removes the file **and** sets `deletedAt`. `ownerId` is optional; records without one resolve for admins only.
- `POST /api/media/images` (any logged-in user, field `images`, up to 5 files) returns `[{ id, url, filename, mimeType, size, uploadedAt }]`.
- `MediaLookupService.resolveOwned(ids, actor)` (`MediaLookupModule`, no controllers, also exported by `MediaModule`) returns trusted `{ id, url, mime, bytes }` in the order of `ids`, in one query. It throws 400 if any id is malformed, unknown, deleted or uploaded by someone else (admins may resolve any). It doesn't filter by type: the caller applies its own rules (Member 3 for hotel photos).

## Testing

```bash
cd backend
npm run test:blog     # Member 6 e2e tests, in-memory MongoDB (no Atlas needed)
```

The first run downloads a MongoDB binary. Other members' modules are replaced by fakes in these tests.

Live checks against Atlas: 41/41 passed on 2026-11-16 (posts, comments, likes, uploads, reports); 8 official airports seeded.
On 2026-11-18 the full reference data was seeded on Atlas: 8 countries, 8 cities, 8 airports and 8 attractions, with every link checked.

**Swagger (`/api/docs`) until Member 1's login exists:** protected routes read two temporary headers, `x-user-id` (any 24-hex id) and `x-user-role` (`user`, `admin`, `airline_moderator` or `hotel_moderator`; default `user`). This is a test-only placeholder that anyone can fake; it is replaced by Member 1's guard before submission.

## Rules and limits

Pagination, tag, image, comment and review limits follow the project requirements; the rest were agreed in the team. Each can be changed in one place.

| Rule | Value | Defined in (`backend/src/…`) |
|---|---|---|
| Pagination | `page` from 1, `limit` default 10, max 10 | `common/dto/pagination-query.dto.ts` |
| Post title | 3–150 characters | `blog/blog.constants.ts` |
| Post content | 1–20,000 characters (plain text or Markdown) | `blog/blog.constants.ts` |
| Post status | `draft` or `published` | `blog/schemas/post.schema.ts` |
| Tags | up to 5 per post, 2–30 chars, `a-z 0-9 -`, trimmed, lowercased, no duplicates | `blog/blog.constants.ts` |
| Images | JPEG or PNG (checked by file content; WebP gets 415, older WebP files are still served), max 5 MB each, max 5 per post, max 5 per `POST /media/images` request | `media/media.constants.ts`, `blog/blog.constants.ts` |
| Comment | 1–500 characters; edit and delete by its author (admins remove through moderation) | `comments/dto/comment.dto.ts` |
| Likes | one per user per post (unique index); liking twice 409, unliking when not liked 404 | `blog/likes.service.ts` |
| Notifications | post author on a new comment (not on their own); author when content is hidden, restored or deleted; reporter when a report is resolved | `reports/notifications/notification-sender.ts` |
| Report targets | `post`, `comment`, `review`, `itinerary` | `reports/reports.constants.ts` |
| Report reasons | `spam`, `harassment`, `hate_speech`, `inappropriate`, `misinformation`, `other` (description required); description max 500 | `reports/reports.constants.ts` |
| Duplicate / own reports | one pending report per user per item (409); reporting your own content 403 | `reports/reports.service.ts` |
| Report statuses | `pending` → `dismissed` / `action_taken`; `closed` when the content is deleted by its author | `reports/reports.constants.ts` |
| Review | rating whole number 1–5; comment optional, up to 1,000 characters; one per booking; edit and delete by its author | `reviews/dto/review.dto.ts` |
| Review eligibility | your own hotel booking with status `completed` (set by Member 3 after check-out) | `reviews/member3.ports.ts` |
| E-ticket | `GET /api/flight-bookings/{id}/e-ticket/pdf`; confirmed bookings; access as Member 2's `getETicket` decides; times in each airport's IANA zone; names in passport (Latin) spelling | `tickets/` |
| Sort options | posts: `newest`, `oldest`, `most_liked`, `most_commented`, `relevance` (with `q`); my posts: `newest`, `oldest`, `recently_updated`; comments: `oldest`, `newest`; reviews: `newest`, `highest`, `lowest` | the matching `dto/` files |

The e-ticket JSON (`GET /api/flight-bookings/{id}/e-ticket`) and the passenger export (FLT-29) are Member 2's endpoints.
