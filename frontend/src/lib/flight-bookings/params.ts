import { isCabinClass, isIdempotencyKey, isObjectId, PASSENGER_COUNT_MAX } from "./rules";
import type { CabinClass, PassengerCounts } from "./types";

type RawParams = Record<string, string | string[] | undefined>;

export type BookRequest = {
  legs: { flightId: string; cabinClass: CabinClass }[];
  passengers: PassengerCounts;
  /** Idempotency key of an earlier hold, kept in the URL so a reload gets the same hold back. */
  key: string | null;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function count(v: string | string[] | undefined, fallback: number, min: number): number | null {
  const raw = first(v);
  if (raw === undefined || raw === "") return fallback;
  if (!/^\d{1,3}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= min && n <= PASSENGER_COUNT_MAX ? n : null;
}

/**
 * Reads the hand-off from the flight search results:
 * /flights/book?outbound=<id>&return=<id>&cabin=economy&returnCabin=business&adults=2&children=1&infants=0
 * Returns null when the link is incomplete or invalid.
 */
export function parseBookParams(params: RawParams): BookRequest | null {
  const outbound = first(params.outbound);
  const ret = first(params.return);
  const cabin = first(params.cabin);
  const returnCabin = first(params.returnCabin) ?? cabin;
  const key = first(params.key);

  if (!isObjectId(outbound) || !isCabinClass(cabin)) return null;
  if (ret !== undefined && (!isObjectId(ret) || ret === outbound || !isCabinClass(returnCabin))) {
    return null;
  }

  const adults = count(params.adults, 1, 1);
  const children = count(params.children, 0, 0);
  const infants = count(params.infants, 0, 0);
  if (adults === null || children === null || infants === null) return null;
  if (infants > adults) return null;

  const legs = [{ flightId: outbound, cabinClass: cabin }];
  if (ret !== undefined && isCabinClass(returnCabin)) {
    legs.push({ flightId: ret, cabinClass: returnCabin });
  }

  return {
    legs,
    passengers: { adults, children, infants },
    key: isIdempotencyKey(key) ? key : null,
  };
}
