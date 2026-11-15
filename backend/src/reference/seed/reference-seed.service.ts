import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AnyBulkWriteOperation, Model } from 'mongoose';
import { Airport } from '../schemas/airport.schema';
import { parseAirportsCsv, ReferenceFileError, SkippedRow } from './airport-rows';

export interface StepResult {
  dataset: string;
  file: string;
  /** false = step didn't run (TODO dataset); `message` says why. */
  ran: boolean;
  message?: string;
  inserted: number;
  updated: number;
  unchanged: number;
  skipped: SkippedRow[];
}

const notRun = (dataset: string, file: string, message: string): StepResult => ({
  dataset,
  file,
  ran: false,
  message,
  inserted: 0,
  updated: 0,
  unchanged: 0,
  skipped: [],
});

/**
 * Loads the official reference CSVs (Mock Data PDF) into MongoDB. Every step
 * upserts by its natural key, so running the seed again inserts nothing new
 * and only updates rows whose CSV values changed.
 * Order: countries -> cities -> airports -> attractions (each refers to the one before).
 */
@Injectable()
export class ReferenceSeedService {
  constructor(@InjectModel(Airport.name) private readonly airports: Model<Airport>) {}

  async seedAll(dataDir: string): Promise<StepResult[]> {
    return [
      this.seedCountries(dataDir),
      this.seedCities(dataDir),
      await this.seedAirports(dataDir),
      this.seedAttractions(dataDir),
    ];
  }

  // TODO (Member 6): Countries.csv not provided yet. Add its schema and loader here.
  seedCountries(dataDir: string): StepResult {
    return this.todo('countries', dataDir, 'Countries.csv');
  }

  // TODO (Member 6): Cities.csv not provided yet. Add its schema and loader here.
  seedCities(dataDir: string): StepResult {
    return this.todo('cities', dataDir, 'Cities.csv');
  }

  // TODO (Member 6): Attractions.csv not provided yet. Add its schema and loader here.
  seedAttractions(dataDir: string): StepResult {
    return this.todo('attractions', dataDir, 'Attractions.csv');
  }

  /** Upserts Airports.csv by iataCode. Throws ReferenceFileError if the file is missing or unusable. */
  async seedAirports(dataDir: string): Promise<StepResult> {
    const file = join(dataDir, 'Airports.csv');
    if (!existsSync(file)) throw new ReferenceFileError(`Airports.csv not found in ${dataDir}`);
    const { rows, skipped } = parseAirportsCsv(readFileSync(file, 'utf8'));

    // The unique iataCode index must exist before upserting (it's what makes
    // concurrent or repeated runs safe), even if autoIndex is off.
    await this.airports.createIndexes();

    let inserted = 0;
    let updated = 0;
    let unchanged = 0;
    if (rows.length) {
      const ops: AnyBulkWriteOperation<Airport>[] = rows.map(({ iataCode, ...fields }) => {
        const unset = (['city', 'country'] as const).filter((k) => fields[k] === undefined);
        return {
          updateOne: {
            filter: { iataCode },
            update: {
              $set: fields,
              ...(unset.length && { $unset: Object.fromEntries(unset.map((k) => [k, ''])) }),
            },
            upsert: true,
          },
        };
      });
      const res = await this.airports.bulkWrite(ops, { ordered: false });
      inserted = res.upsertedCount;
      updated = res.modifiedCount;
      unchanged = res.matchedCount - res.modifiedCount;
    }
    return { dataset: 'airports', file, ran: true, inserted, updated, unchanged, skipped };
  }

  private todo(dataset: string, dataDir: string, fileName: string): StepResult {
    const file = join(dataDir, fileName);
    const message = existsSync(file)
      ? `${fileName} found, but its loader isn't written yet (TODO); skipped`
      : `TODO: waiting for ${fileName}; skipped`;
    return notRun(dataset, file, message);
  }
}
