# Proposal to Members 2 + 5: reuse hotel and flight search

**Status:** Proposed for team agreement; not an agreed or implemented contract. Prepared by Member 3 for discussion, not sent.

**Basis:** [Approved hotel design](../specs/2026-11-13-member3-hotels-milestone1-design.md) and [implementation plan, Task 9](../plans/2026-11-13-member3-hotels-milestone1.md).

Member 5 should consume the same hotel search that serves the public API. Member 3 will export `HotelSearchService` from `HotelsModule`; Member 2 owns the equivalent flight contract and its flight-specific rules. This keeps itinerary results consistent with standalone searches without duplicating either inventory implementation.

## Ownership and shared conventions

| Owner | Responsibility |
| --- | --- |
| Member 3 | Hotel availability, feasible room selections, hotel price/rating filters, sorting and hotel result payload |
| Member 2 | Flight search inputs/results, seat availability and any leg/passenger semantics |
| Member 5 | Itinerary composition and its UI/API, consuming the exported search services |
| Member 6 | Official reference-data mapping, supported currencies/exponents, and hotel review summaries |

Use dependency injection and exported domain services within the existing NestJS backend. Member 5 should not call localhost HTTP, query hotel collections directly or reproduce room availability logic. Member 3 does not build flight search or itinerary orchestration.

## Proposed hotel input

These types match the implementation plan. Internal reference IDs are `Types.ObjectId`; HTTP DTOs accept validated strings and convert them. `LocalDate` is a validated `YYYY-MM-DD` calendar date; `MinorUnits` is a nonnegative safe integer.

```ts
type HotelSearchInput = {
  cityId?: Types.ObjectId; countryId?: Types.ObjectId;
  checkIn: LocalDate; checkOut: LocalDate;
  guests: number; roomCount: number;
  currency?: Currency; minPrice?: MinorUnits; maxPrice?: MinorUnits;
  minRating?: number;
  sort: 'priceAsc' | 'priceDesc' | 'ratingAsc' | 'ratingDesc' | 'id';
  page: number; limit: number;
};
HotelSearchService.search(input: HotelSearchInput): Promise<SearchPage>;
```

At least one destination is required; both supplied IDs must be consistent official references. Public defaults are `roomCount=1`, `sort='id'`, `page=1`, `limit=20`; maximum limit is 100. Guests/roomCount are positive integers. Member 5's direct service call supplies those resolved defaults, and the service validates them too. Hotel `roomCount` means distinct individually bookable rooms, not flight seats, passengers or legs.

Dates consume `[checkIn,checkOut)`, with nights counted as calendar days in the hotel's IANA zone, unaffected by DST. Destination date interpretation must not silently become the browser's time zone. Hotel-local interpretation is an explicit Member 3 design choice to coordinate; Member 2 supplies its flight time/zone conventions.

## Proposed hotel result

```ts
type RoomView = {
  id: string; hotelId: string; roomNumber: string; type: string;
  beds: number; occupancy: number; nightlyPrice: MinorUnits;
  active: boolean; stayTotal?: MinorUnits;
};
type SearchPage = {
  items: readonly {
    hotel: HotelView;
    rating: { average: number | null; count: number };
    matchingNightlyPrice: MinorUnits; currency: Currency;
    rooms: readonly RoomView[];
  }[];
  page: number; limit: number; total: number;
  checkIn: LocalDate; checkOut: LocalDate;
};
```

`HotelView` is Member 3's exported hotel profile DTO: ID, name/address/description, destination references, validated photos, star class/amenities, policy/version, check-in/out times, time zone, currency and active state. Its optional public-detail review fields do not change the search-level rating contract. Dated room results include `stayTotal`; prices are integers in the enclosing hotel's currency, with currency exponent supplied by reference data.

A hotel qualifies only if exactly the requested number of free rooms can accommodate the guest count together for **every night**. `matchingNightlyPrice` is the cheapest room that can participate in such a selection, not the total cost of that selection. Example: capacities `[1,2,4]`, nightly prices `[1,20,30]`, two rooms/six guests returns matching price `20`, because the room priced `1` cannot participate. `rooms` contains the full-stay free room list so callers can display/select rooms; booking separately validates per-room adults/children and capacity.

`total` counts matching hotels after destination, availability, occupancy, currency/price and rating filters, before pagination. Sorting uses hotel ID ascending for ties. Rating filters accept 1–5 and exclude unrated hotels; rating sorting puts unrated last. Reviews being unavailable is an explicit dependency error, not evidence that hotels are unrated.

## Money and advisory availability

Workbook requirements include nightly-price bounds, rating filters and price/rating sorting. Member 3's proposed currency rule is: money filters or price sorting **require a currency** and search that currency's hotels. Bounds are inclusive and apply to `matchingNightlyPrice`. No raw minor-unit comparison across currencies and no implicit budget FX conversion occur here. Unfiltered ID/rating search can return multiple explicit currencies.

Search never holds inventory or promises a final purchase price. It reconciles expired holds before evaluating availability; creating a reservation rechecks hotel/room state, dates and prices transactionally. Member 5 must handle a later 409 and refreshed prices rather than sending client totals as authoritative booking data. A confirmed hotel reservation's snapshots remain unchanged by subsequent search results or profile edits.

## Acceptance tests to run together

- Public hotel search and Member 5's direct service call with normalized identical inputs return identical IDs/prices/order/pagination.
- Missing middle-night availability excludes a room; adjacent date ranges work; expired holds release correctly; provider deactivation hides hotels.
- The capacity/price example above returns `20`; insufficient feasible capacity excludes the hotel despite enough individual free rooms.
- Inclusive price endpoints, unrated behavior and stable ID tie-breaks survive multiple pages; filtering precedes pagination.
- JPY/KWD results retain exact minor units; monetary sorting without a currency fails; no FX conversion occurs implicitly.
- Rebooking between search and purchase causes the expected booking conflict without partial inventory allocation.

## Decisions requested

1. Member 5: accept this hotel input/result and direct NestJS service reuse, including defaults, pagination and advisory-price handling.
2. Member 2: supply your actual flight search contract; identify common destination/currency/error conventions without forcing hotel roomCount into flight semantics.
3. Members 2 + 5 + 6: confirm canonical city/country IDs and currency metadata; flag any cross-currency product requirement for a separate agreement.
4. Members 2 + 5: agree on local-date versus flight timestamp display and on surfacing missing dependencies/booking conflicts in itinerary flows.

These interfaces are proposed seams. Real reference/review adapters and itinerary consumption are not yet verified; explicit test doubles demonstrate only isolated Member 3 behavior.
