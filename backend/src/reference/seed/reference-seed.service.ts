import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Model, Types } from 'mongoose';
import { Airport } from '../schemas/airport.schema';
import { Attraction } from '../schemas/attraction.schema';
import { City } from '../schemas/city.schema';
import { Country } from '../schemas/country.schema';
import { parseAirportsCsv } from './airport-rows';
import { ReferenceFileError, SkippedRow } from './csv-file';
import { parseAttractionsCsv, parseCitiesCsv, parseCountriesCsv } from './place-rows';

export interface StepResult {
  dataset: string;
  file: string;
  inserted: number;
  updated: number;
  unchanged: number;
  /** Rows not written, with their line number and reasons. */
  skipped: SkippedRow[];
  /** Written, but worth a look (e.g. an airport whose city isn't in Cities.csv). */
  warnings: string[];
}

type Counts = Pick<StepResult, 'inserted' | 'updated' | 'unchanged'>;

/**
 * Loads the official reference CSVs (Mock Data workbook) into MongoDB.
 * Order: countries -> cities -> airports -> attractions, so each parent exists
 * before its children are linked. Every step upserts by its official code, so:
 *  - running the seed again inserts nothing and only updates changed values;
 *  - a record's _id never changes, so references to it (Member 5) stay valid.
 */
@Injectable()
export class ReferenceSeedService {
  constructor(
    @InjectModel(Country.name) private readonly countries: Model<Country>,
    @InjectModel(City.name) private readonly cities: Model<City>,
    @InjectModel(Airport.name) private readonly airports: Model<Airport>,
    @InjectModel(Attraction.name) private readonly attractions: Model<Attraction>,
  ) {}

  async seedAll(dataDir: string): Promise<StepResult[]> {
    const results: StepResult[] = [];
    results.push(await this.seedCountries(dataDir));
    results.push(await this.seedCities(dataDir));
    results.push(await this.seedAirports(dataDir));
    results.push(await this.seedAttractions(dataDir));
    return results;
  }

  /** Countries.csv, upserted by code. */
  async seedCountries(dataDir: string): Promise<StepResult> {
    const file = join(dataDir, 'Countries.csv');
    const { rows, skipped } = parseCountriesCsv(read(file));
    const counts = await upsert(
      this.countries,
      rows.map(({ code, ...fields }) => ({ filter: { code }, set: fields })),
    );
    return { dataset: 'countries', file, ...counts, skipped, warnings: [] };
  }

  /** Cities.csv, upserted by code; each city linked to its country (code + ObjectId). */
  async seedCities(dataDir: string): Promise<StepResult> {
    const file = join(dataDir, 'Cities.csv');
    const parsed = parseCitiesCsv(read(file));
    const countryIds = await idsByCode(this.countries, parsed.rows.map((r) => r.countryCode));

    const skipped = [...parsed.skipped];
    const ops: Op[] = [];
    for (const r of parsed.rows) {
      const country = countryIds.get(r.countryCode);
      if (!country) {
        skipped.push({ line: r.line, reasons: [`country_code "${r.countryCode}" not found in countries`] });
        continue;
      }
      ops.push({ filter: { code: r.code }, set: { name: r.name, countryCode: r.countryCode, country } });
    }
    const counts = await upsert(this.cities, ops);
    return { dataset: 'cities', file, ...counts, skipped: bySortedLine(skipped), warnings: [] };
  }

  /** Airports.csv, upserted by iataCode. Unknown city/country codes are warnings, not skips. */
  async seedAirports(dataDir: string): Promise<StepResult> {
    const file = join(dataDir, 'Airports.csv');
    const { rows, skipped } = parseAirportsCsv(read(file));

    const [cityCodes, countryCodes] = await Promise.all([
      knownCodes(this.cities, rows.flatMap((r) => (r.city ? [r.city] : []))),
      knownCodes(this.countries, rows.flatMap((r) => (r.country ? [r.country] : []))),
    ]);
    const warnings: string[] = [];
    for (const r of rows) {
      if (r.city && !cityCodes.has(r.city)) warnings.push(`${r.iataCode}: city "${r.city}" not found in cities`);
      if (r.country && !countryCodes.has(r.country)) {
        warnings.push(`${r.iataCode}: country "${r.country}" not found in countries`);
      }
    }

    const counts = await upsert(
      this.airports,
      rows.map(({ iataCode, ...fields }) => {
        const unset = (['city', 'country'] as const).filter((k) => fields[k] === undefined);
        return { filter: { iataCode }, set: fields, unset };
      }),
    );
    return { dataset: 'airports', file, ...counts, skipped, warnings };
  }

  /** Attractions.csv, upserted by code; each attraction linked to its city (code + ObjectId). */
  async seedAttractions(dataDir: string): Promise<StepResult> {
    const file = join(dataDir, 'Attractions.csv');
    const parsed = parseAttractionsCsv(read(file));
    const cityIds = await idsByCode(this.cities, parsed.rows.map((r) => r.cityCode));

    const skipped = [...parsed.skipped];
    const ops: Op[] = [];
    for (const r of parsed.rows) {
      const city = cityIds.get(r.cityCode);
      if (!city) {
        skipped.push({ line: r.line, reasons: [`city_id "${r.cityCode}" not found in cities`] });
        continue;
      }
      ops.push({ filter: { code: r.code }, set: { name: r.name, cityCode: r.cityCode, city } });
    }
    const counts = await upsert(this.attractions, ops);
    return { dataset: 'attractions', file, ...counts, skipped: bySortedLine(skipped), warnings: [] };
  }
}

interface Op {
  filter: Record<string, string>;
  set: Record<string, unknown>;
  unset?: readonly string[];
}

function read(file: string): string {
  if (!existsSync(file)) throw new ReferenceFileError(`${file.split(/[\\/]/).pop()} not found in ${join(file, '..')}`);
  return readFileSync(file, 'utf8');
}

/** One unordered bulkWrite of upserts. Unique indexes are built first, so repeated runs can't duplicate. */
async function upsert<T>(model: Model<T>, ops: Op[]): Promise<Counts> {
  await model.createIndexes();
  if (!ops.length) return { inserted: 0, updated: 0, unchanged: 0 };
  const res = await model.bulkWrite(
    ops.map(({ filter, set, unset }) => ({
      updateOne: {
        filter,
        update: {
          $set: set,
          ...(unset?.length && { $unset: Object.fromEntries(unset.map((k) => [k, ''])) }),
        },
        upsert: true,
      },
    })) as never,
    { ordered: false },
  );
  return {
    inserted: res.upsertedCount,
    updated: res.modifiedCount,
    unchanged: res.matchedCount - res.modifiedCount,
  };
}

async function idsByCode<T extends { code: string }>(
  model: Model<T>,
  codes: string[],
): Promise<Map<string, Types.ObjectId>> {
  const docs = await model
    .find({ code: { $in: [...new Set(codes)] } } as never, { code: 1 })
    .lean<{ _id: Types.ObjectId; code: string }[]>();
  return new Map(docs.map((d) => [d.code, d._id]));
}

async function knownCodes<T extends { code: string }>(model: Model<T>, codes: string[]): Promise<Set<string>> {
  return new Set((await idsByCode(model, codes)).keys());
}

const bySortedLine = (rows: SkippedRow[]) => [...rows].sort((a, b) => a.line - b.line);
