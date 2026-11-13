# Proposal to Member 6: hotel reviews, reference data and validated media

**Status:** Proposed for team agreement; not an agreed or implemented contract. Prepared by Member 3 for discussion, not sent.

**Basis:** [Approved hotel design](../specs/2026-11-13-member3-hotels-milestone1-design.md) and [implementation plan, Tasks 3, 4, 6 and 9](../plans/2026-11-13-member3-hotels-milestone1.md).

Member 3 needs authoritative shared reference/media data and your review reads. We will provide authoritative hotel booking ownership/completion eligibility. Each module should keep its own writes and authorization responsibilities.

## Ownership

| Member 3 supplies | Member 6 supplies |
| --- | --- |
| Hotel booking owner, hotel ID and reconciled completed eligibility | Review create/read/update/delete routes and review authorization |
| Hotel detail/search composition using review data | One-review-per-booking constraint, rating aggregation and summary/list reads |
| Hotel profile validation against official references | Official city/country identifiers and supported currency metadata |
| Maximum hotel photo count and hotel photo-field validation | Shared upload infrastructure and authoritative validated image metadata |

Review routes such as `/api/hotel-bookings/:id/review` and `/api/hotels/:id/reviews` belong to Member 6. Member 3 will not duplicate them or update review collections/aggregates. Optional hotel replies are outside our milestone scope. Flight eligibility or Member 2's export/e-ticket work should be coordinated separately with Member 2; it is not a Member 3 deliverable.

## Proposed review eligibility seam

```ts
BookingLifecycleService.reviewEligibility(
  ownerId: Types.ObjectId, bookingId: Types.ObjectId,
): Promise<{
  bookingId: string; hotelId: string; ownerId: string; eligible: boolean;
}>;
```

Call this with the real authenticated actor's owner ID, never a client-chosen owner field. Member 3 denies a different owner, reconciles the booking, then returns authoritative eligibility. Pending, expired, cancelled and still-confirmed stays are ineligible. One completed multi-room reservation yields **one** eligible booking, not one entitlement per room.

The workbook requires completed-stay reviews and one review per reservation. The hotel implementation follows its literal completion date rule: the current local date in the booking's snapshotted IANA zone must be **later than** checkout. Checkout day is still ineligible. Explicit zones/snapshot use are implementation choices to align; a check-out-time shortcut would change the approved hotel behavior.

Member 6 enforces uniqueness atomically using a unique `hotelBookingId` index, not an application-only “does a review exist?” check. Please agree whether deleting a hotel review allows recreation or retains its booking entitlement; the chosen deletion/editing policy must preserve the required one-review-per-booking rule. Concurrent submissions must produce at most one review; Member 3 does not reserve review slots.

## Proposed review read ports

```ts
ReviewPort.summaries(hotelIds: readonly Types.ObjectId[]):
  Promise<ReadonlyMap<string, { average: number | null; count: number }>>;
ReviewPort.list(hotelId: Types.ObjectId, page: number, limit: number):
  Promise<{ items: readonly unknown[]; total: number }>;
```

Map keys are canonical string hotel IDs. For an existing hotel with no reviews, return `{average:null,count:0}`; an absent result or failed dependency must not be interpreted as zero reviews. Return an explicit entry for every requested existing hotel. Please supply the actual review-item DTO to replace the temporary `unknown` item boundary before integration; public details must expose only your approved public fields.

Member 3 uses batch summaries for rating filtering/sorting and your paginated list for details. Member 6 owns aggregate updates after review writes/deletes; we need the promised freshness behavior so search does not indefinitely show an old rating. An unavailable adapter fails explicitly rather than fabricating a rating. We propose direct exported NestJS providers, not internal HTTP calls or copied aggregation logic.

## Proposed official reference/currency ports

```ts
ReferencePort.validateDestination(cityId: Types.ObjectId,
  countryId: Types.ObjectId): Promise<void>;
ReferencePort.currency(code: string):
  Promise<{ code: Currency; minorUnitDigits: number }>;
```

Please confirm the actual official-data ID mapping, including whether the shared source IDs are external codes that map to internal ObjectIds. Member 3 stores agreed references and validates that a city belongs to the supplied country; we do not invent seed records. Unsupported references/currencies produce validation errors; missing reference service produces an unavailable-dependency error.

All hotel monetary amounts are checked integer minor units, including currencies with zero or three decimal places. We need an authoritative supported-currency list and exponent, not a hardcoded two-decimal assumption. Member 3's proposed monetary search requires a selected currency and does not convert via the budget FX API; confirm this metadata supports that approach.

## Proposed validated media port

```ts
MediaPort.resolvePhotos(ids: readonly string[]): Promise<readonly {
  id: string; url: string; mime: 'image/jpeg' | 'image/png'; bytes: number;
}[]>;
```

Hotel profiles accept at most **five JPG/PNG images, 5 MB each** under GEN-08. Member 6's upload mechanism validates the actual uploaded content and size, stores trusted metadata and resolves its identifiers; Member 3 enforces the hotel count/type/size rules using that metadata. An arbitrary remote URL or client-provided MIME/byte count is not evidence of validation.

Please confirm whether the shared media service also needs actor/ownership or attach-permission context in this proposed method, and how expired/deleted uploads are handled. Before integration the adapter must preserve your authorization policy; an unprotected “resolve any ID” shortcut is not acceptable. Agree on the exact byte limit represented by 5 MB and use the same boundary on both sides.

## Acceptance tests to run together

- Owner of a completed multi-room booking can create one review; another owner cannot; simultaneous duplicate writes meet the unique index.
- Checkout day is ineligible; next local date becomes eligible after reconciliation, including a restarted server and DST boundary.
- Pending/expired/cancelled/in-progress bookings cannot be reviewed, regardless of a client-supplied status or hotel ID.
- Review create/edit/delete updates public details and rating search according to the agreed freshness; unrated is distinct from unavailable.
- Invalid IDs, city/country mismatches and unsupported currencies fail; JPY/KWD metadata preserves exact integer prices.
- Five valid uploads work; a sixth, wrong actual format, oversized file, unknown/unvalidated ID or denied attachment fails. Test the exact agreed size boundary and deleted-media behavior.

## Decisions requested

1. Confirm the eligibility call, public review DTO, uniqueness/deletion policy and batch summary contract/freshness.
2. Share canonical destination mappings and supported currency/exponent lookup conventions.
3. Confirm validated-media ownership checks, identifier lifecycle and 5 MB byte interpretation; provide the actual exported providers/tokens.
4. Schedule real integration tests for these paths; explicit doubles are useful for isolated tests but do not prove shared integration.

The inspected backend does not yet provide these agreed peer contracts. Member 3's unavailable adapters fail closed; we will keep real reference/media/review integration marked pending until the corresponding checks pass.
