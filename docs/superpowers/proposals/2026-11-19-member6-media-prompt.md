# Prompt for Member 6's coding agent: hotel photo integration with Member 3

You are working in the Travel Platform NestJS backend (`backend/`), on Member 6's branch `feature/BLG-blog-community`. Member 3 (hotels) needs your shared media module to expose trusted, owner-checked image metadata. Implement exactly the following. Do not edit Member 3's files, and do not import any hotel module from media code (no circular imports).

## Why
Hotel moderators attach uploaded photos to a hotel by ID. Member 3 must not trust a client-supplied URL, MIME type or byte count, so it needs to look up photos that *your* `MediaService` validated and stored, and to know who uploaded them.

## What to build

1. **Persist every validated upload.** Add a `MediaAsset` schema (collection `media_assets`):
   `{ _id: ObjectId, ownerId: ObjectId, filename: string (unique), url: string, mimeType: string, size: number, uploadedAt: Date, deletedAt?: Date }`.
   Extend `MediaService.saveImages(files, ownerId)` to create one record per stored file and return the existing `StoredImageDto` plus `id` (the record `_id` as a string). Keep the current validation (real bytes, extension, 5 MB = `5 * 1024 * 1024`, JPEG/PNG/WebP). Update existing callers (blog posts, reports, activity images) to pass the authenticated user's ID; their behavior must not change. `deleteImage(s)` must set `deletedAt` on the record.

2. **Generic upload endpoint.** `POST /api/media/images` (multipart field `images`, up to 5 files per request, `@ImageUpload('images', 5)`), protected by the shared auth guard. Returns an array of `{ id, url, filename, mimeType, size, uploadedAt }`. Swagger-document it.

3. **Lookup export.** Create `MediaLookupModule` (no controllers, imports only `MongooseModule.forFeature` for `MediaAsset`) exporting `MediaLookupService` with:

```ts
resolveOwned(
  ids: readonly string[],
  actor: { userId: Types.ObjectId; role: string },
): Promise<readonly { id: string; url: string; mime: string; bytes: number }[]>
```
   - Returns results in the same order as `ids`, one per ID, mapping `mimeType -> mime` and `size -> bytes`.
   - Throws `BadRequestException` if any ID is malformed, unknown, soft-deleted, or belongs to another user. Role `admin` may resolve any non-deleted asset.
   - Do not filter by file type here; Member 3 rejects types it does not allow (it accepts the same three types you store, `image/jpeg`, `image/png` and `image/webp`, and rejects anything else; max 5 photos, each <= 5 MiB, and checks the byte limit with the same `5 * 1024 * 1024`).
   - Must be a single `find` query, not one query per ID.

4. **Exports.** `MediaModule` must export `MediaLookupModule` (or re-export `MediaLookupService`) so Member 3 can import it. Verify `MediaLookupModule` and everything it imports contain no import from `hotels/`, `hotel-bookings/` or `rooms/`.

## Tests (add to `test/blog`, run with `npm run test:blog`)
- Upload JPEG, PNG and WebP: records created with the correct owner, `mime`, `bytes`; all three are stored, and WebP resolves through `resolveOwned` with `mime: 'image/webp'`.
- `resolveOwned`: returns `image/jpeg`, `image/png` and `image/webp` assets unfiltered; preserves order; rejects another user's asset, an unknown or malformed ID and a soft-deleted asset; admin may resolve another user's asset; performs one query.
- A file whose bytes do not match its extension is rejected and creates no record or file.
- Blog post, report and activity image flows still pass unchanged.

## When finished, reply with
The exported names and file paths of `MediaLookupModule` and `MediaLookupService`, the `POST /api/media/images` response shape, and the passing test output. Member 3 will then bind it to `HOTEL_MEDIA` in `hotels/hotel-dependencies.module.ts` with a small adapter, `resolvePhotos(ids, actor) -> MediaLookupService.resolveOwned(ids, actor)`.
