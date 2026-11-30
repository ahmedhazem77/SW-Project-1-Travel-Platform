import { collectRows, readCsv, SkippedRow, SLUG } from './csv-file';

/**
 * Parsers for the official Countries.csv, Cities.csv and Attractions.csv.
 * They check each row on its own (formats, required fields, duplicates);
 * whether a parent code exists is checked by the seed against the database.
 */

export const COUNTRY_COLUMNS = ['code', 'name', 'currency'] as const;
export const CITY_COLUMNS = ['city_id', 'name', 'country_code'] as const;
export const ATTRACTION_COLUMNS = ['attraction_id', 'name', 'city_id'] as const;

export interface CountryRow {
  code: string;
  name: string;
  currency: string;
}
export interface CityRow {
  code: string;
  name: string;
  countryCode: string;
  line: number;
}
export interface AttractionRow {
  code: string;
  name: string;
  cityCode: string;
  line: number;
}
export interface Parsed<T> {
  rows: T[];
  skipped: SkippedRow[];
}

/** code = 2 letters, currency = 3 letters (both stored uppercase), name required. */
export function parseCountriesCsv(text: string): Parsed<CountryRow> {
  return collectRows<CountryRow>(
    readCsv('Countries.csv', text, COUNTRY_COLUMNS),
    (r) => {
      const reasons: string[] = [];
      const code = (r.code ?? '').toUpperCase();
      const currency = (r.currency ?? '').toUpperCase();
      if (!/^[A-Z]{2}$/.test(code)) reasons.push(code ? `code "${r.code}" must be 2 letters` : 'code is required');
      if (!r.name) reasons.push('name is required');
      if (!/^[A-Z]{3}$/.test(currency)) {
        reasons.push(currency ? `currency "${r.currency}" must be 3 letters` : 'currency is required');
      }
      return reasons.length ? { reasons } : { key: code, row: { code, name: r.name, currency } };
    },
    'code',
  );
}

/** city_id = lowercase slug, country_code = 2 letters, name required. */
export function parseCitiesCsv(text: string): Parsed<CityRow> {
  return collectRows<CityRow>(
    readCsv('Cities.csv', text, CITY_COLUMNS),
    (r, line) => {
      const reasons: string[] = [];
      const code = r.city_id ?? '';
      const countryCode = (r.country_code ?? '').toUpperCase();
      if (!SLUG.test(code)) reasons.push(code ? `city_id "${code}" must be a lowercase slug` : 'city_id is required');
      if (!r.name) reasons.push('name is required');
      if (!/^[A-Z]{2}$/.test(countryCode)) {
        reasons.push(countryCode ? `country_code "${r.country_code}" must be 2 letters` : 'country_code is required');
      }
      return reasons.length ? { reasons } : { key: code, row: { code, name: r.name, countryCode, line } };
    },
    'city_id',
  );
}

/** attraction_id = lowercase slug (e.g. att-1), city_id = lowercase slug, name required. */
export function parseAttractionsCsv(text: string): Parsed<AttractionRow> {
  return collectRows<AttractionRow>(
    readCsv('Attractions.csv', text, ATTRACTION_COLUMNS),
    (r, line) => {
      const reasons: string[] = [];
      const code = r.attraction_id ?? '';
      const cityCode = r.city_id ?? '';
      if (!SLUG.test(code)) {
        reasons.push(code ? `attraction_id "${code}" must be a lowercase slug` : 'attraction_id is required');
      }
      if (!r.name) reasons.push('name is required');
      if (!SLUG.test(cityCode)) reasons.push(cityCode ? `city_id "${cityCode}" must be a lowercase slug` : 'city_id is required');
      return reasons.length ? { reasons } : { key: code, row: { code, name: r.name, cityCode, line } };
    },
    'attraction_id',
  );
}
