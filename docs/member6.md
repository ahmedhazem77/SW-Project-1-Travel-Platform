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

- Loads the official CSVs from `backend/data/reference/`. Today: **Airports.csv** (8 airports). Countries, Cities and Attractions are TODO steps that print "skipped" until their CSVs are added.
- Safe to run any number of times: airports are upserted by `iataCode` (unique index), so a second run prints `inserted 0, updated 0`.
- Bad rows are skipped and logged with their line number and reason. The run fails (exit code 1) only if a file is missing or unreadable.
- Collection `airports`, schema `backend/src/reference/schemas/airport.schema.ts`: `iataCode, name, city (slug, e.g. cairo), country (ISO code, e.g. EG), timezone (IANA)`.
- Admin accounts are seeded by Member 1's own script.

## Image uploads

- Stored under `UPLOADS_DIR` with random file names and served at `GET /api/media/{filename}`. The URL in each post's `images[].url` opens in a browser.
- One reusable service for every module: import `MediaModule`, inject `MediaService` (`saveImages`, `deleteImage(s)`), and use the `@ImageUpload(field, maxCount)` decorator for the Swagger form. See `backend/src/media/`.

## Testing

```bash
cd backend
npm run test:blog     # Member 6 e2e tests, in-memory MongoDB (no Atlas needed)
```

The first run downloads a MongoDB binary. Other members' modules are replaced by fakes in these tests.

Live checks against Atlas: 41/41 passed on 2026-11-16 (posts, comments, likes, uploads, reports); 8 official airports seeded.

**Swagger (`/api/docs`) until Member 1's login exists:** protected routes read two temporary headers, `x-user-id` (any 24-hex id) and `x-user-role` (`user`, `admin`, `airline_moderator` or `hotel_moderator`; default `user`). This is a test-only placeholder that anyone can fake; it is replaced by Member 1's guard before submission.

## Rules and limits

The project PDF sets no values for these; they were agreed in the team and can be changed in one place each.

| Rule | Value | Defined in (`backend/src/…`) |
|---|---|---|
| Pagination | `page` from 1, `limit` default 10, max 50 | `common/dto/pagination-query.dto.ts` |
| Post title | 3–150 characters | `blog/blog.constants.ts` |
| Post content | 1–20,000 characters (plain text or Markdown) | `blog/blog.constants.ts` |
| Post status | `draft` or `published` | `blog/schemas/post.schema.ts` |
| Tags | up to 10 per post, 2–30 chars, `a-z 0-9 -`, trimmed, lowercased, no duplicates | `blog/blog.constants.ts` |
| Images | JPEG, PNG or WebP (checked by file content), max 5 MB each, max 10 per post | `media/media.constants.ts`, `blog/blog.constants.ts` |
| Comment | 1–1,000 characters; edit and delete by its author (admins remove through moderation) | `comments/dto/comment.dto.ts` |
| Likes | one per user per post (unique index); liking twice 409, unliking when not liked 404 | `blog/likes.service.ts` |
| Notifications | post author on a new comment (not on their own); author when content is hidden, restored or deleted; reporter when a report is resolved | `reports/notifications/notification-sender.ts` |
| Report targets | `post`, `comment`, `review` | `reports/reports.constants.ts` |
| Report reasons | `spam`, `harassment`, `hate_speech`, `inappropriate`, `misinformation`, `other` (description required); description max 500 | `reports/reports.constants.ts` |
| Duplicate / own reports | one pending report per user per item (409); reporting your own content 403 | `reports/reports.service.ts` |
| Report statuses | `pending` → `dismissed` / `action_taken`; `closed` when the content is deleted by its author | `reports/reports.constants.ts` |
| Review | rating whole number 1–5; comment 10–1,000 characters; one per booking; edit and delete by its author | `reviews/dto/review.dto.ts` |
| Review eligibility | your own hotel booking with status `completed` (set by Member 3 after check-out) | `reviews/member3.ports.ts` |
| E-ticket | `GET /api/flight-bookings/{id}/e-ticket/pdf`; confirmed bookings; access as Member 2's `getETicket` decides; times in each airport's IANA zone; names in passport (Latin) spelling | `tickets/` |
| Sort options | posts: `newest`, `oldest`, `most_liked`, `most_commented`, `relevance` (with `q`); my posts: `newest`, `oldest`, `recently_updated`; comments: `oldest`, `newest`; reviews: `newest`, `highest`, `lowest` | the matching `dto/` files |

The e-ticket JSON (`GET /api/flight-bookings/{id}/e-ticket`) and the passenger export (FLT-29) are Member 2's endpoints.
