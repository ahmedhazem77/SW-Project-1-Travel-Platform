import { collectRows, readCsv, ReferenceFileError, SkippedRow } from './csv-file';

export { ReferenceFileError };
export type { SkippedRow };

/** Columns of the official Airports.csv (Mock Data PDF). */
export const AIRPORT_COLUMNS = ['iata_code', 'name', 'city_id', 'country_code', 'time_zone'] as const;

/** One airport ready to upsert, in Airport schema field names. */
export interface AirportRow {
  iataCode: string;
  name: string;
  city?: string;
  country?: string;
  timezone: string;
}

export interface ParsedAirports {
  rows: AirportRow[];
  skipped: SkippedRow[];
}

/**
 * A real IANA zone name such as "Africa/Cairo" or "UTC". Intl also accepts
 * offsets like "+02:00", which are not IANA names (no daylight-saving rules),
 * so those are rejected by the pattern first.
 */
export function isIanaTimeZone(value: string): boolean {
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * Parses and validates Airports.csv. Bad rows are skipped with reasons; the
 * file is rejected only if it isn't valid CSV or a column is missing.
 *
 * Rules: iata_code = 3 letters (stored uppercase), name and time_zone required,
 * time_zone a valid IANA zone, country_code (if given) = 2 letters, stored
 * uppercase; city_id (if given) = lowercase slug. A repeated iata_code is
 * skipped (the first one wins).
 */
export function parseAirportsCsv(text: string): ParsedAirports {
  const records = readCsv('Airports.csv', text, AIRPORT_COLUMNS);
  return collectRows<AirportRow>(
    records,
    (r) => {
      const reasons: string[] = [];
      const iataCode = (r.iata_code ?? '').toUpperCase();
      const name = r.name ?? '';
      const city = r.city_id ?? '';
      const country = (r.country_code ?? '').toUpperCase();
      const timezone = r.time_zone ?? '';

      if (!iataCode) reasons.push('iata_code is required');
      else if (!/^[A-Z]{3}$/.test(iataCode)) reasons.push(`iata_code "${r.iata_code}" must be 3 letters`);
      if (!name) reasons.push('name is required');
      if (!timezone) reasons.push('time_zone is required');
      else if (!isIanaTimeZone(timezone)) reasons.push(`time_zone "${timezone}" is not a valid IANA time zone`);
      if (country && !/^[A-Z]{2}$/.test(country)) reasons.push(`country_code "${r.country_code}" must be 2 letters`);
      if (city && !/^[a-z0-9]+([_-][a-z0-9]+)*$/.test(city)) reasons.push(`city_id "${city}" must be a lowercase slug`);
      if (reasons.length) return { reasons };

      return {
        key: iataCode,
        row: { iataCode, name, timezone, ...(city && { city }), ...(country && { country }) },
      };
    },
    'iata_code',
  );
}
