/**
 * Phase 1: reference-data seed (airports). Runs ReferenceSeedService (what
 * `npm run seed:reference` runs) against an in-memory MongoDB, using the real
 * backend/data/reference/Airports.csv and temporary CSVs for the bad cases.
 */
import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Model } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Airport } from '../../src/reference/schemas/airport.schema';
import { isIanaTimeZone, parseAirportsCsv, ReferenceFileError } from '../../src/reference/seed/airport-rows';
import { ReferenceSeedModule } from '../../src/reference/seed/reference-seed.module';
import { ReferenceSeedService } from '../../src/reference/seed/reference-seed.service';
import { report } from '../../src/reference/seed/seed-report';

const OFFICIAL_DIR = resolve(__dirname, '../../data/reference');
const HEADER = 'iata_code,name,city_id,country_code,time_zone';

describe('Reference seed: airports (e2e)', () => {
  let mongo: MongoMemoryServer;
  let moduleRef: TestingModule;
  let seed: ReferenceSeedService;
  let airports: Model<Airport>;
  const tempDirs: string[] = [];

  /** A temporary data folder containing only Airports.csv with these lines. */
  const csvDir = (...lines: string[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'ref-seed-'));
    tempDirs.push(dir);
    writeFileSync(join(dir, 'Airports.csv'), lines.join('\r\n') + '\r\n');
    return dir;
  };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    moduleRef = await Test.createTestingModule({
      imports: [MongooseModule.forRoot(mongo.getUri('ref-seed-e2e')), ReferenceSeedModule],
    }).compile();
    await moduleRef.init();
    seed = moduleRef.get(ReferenceSeedService);
    airports = moduleRef.get(getModelToken(Airport.name));
  });
  afterAll(async () => {
    await moduleRef.close();
    await mongo.stop();
    for (const d of tempDirs) rmSync(d, { recursive: true, force: true });
  });

  // ---------------------------------------------------------------- official Airports.csv
  describe('official Airports.csv', () => {
    it('S1 first run inserts all 8 airports, nothing skipped', async () => {
      const r = await seed.seedAirports(OFFICIAL_DIR);
      expect(r).toMatchObject({ dataset: 'airports', ran: true, inserted: 8, updated: 0, unchanged: 0, skipped: [] });
      expect(await airports.countDocuments()).toBe(8);
      const codes = (await airports.find().sort({ iataCode: 1 }).lean()).map((a) => a.iataCode);
      expect(codes).toEqual(['CAI', 'CDG', 'DXB', 'FRA', 'HND', 'JFK', 'LHR', 'RUH']);
    });

    it("S2 CSV columns map to Member 2's field names", async () => {
      const cai = await airports.findOne({ iataCode: 'CAI' }).lean();
      expect(cai).toMatchObject({
        iataCode: 'CAI',
        name: 'Cairo International Airport',
        city: 'cairo',
        country: 'EG',
        timezone: 'Africa/Cairo',
      });
      expect(await airports.findOne({ iataCode: 'JFK' }).lean()).toMatchObject({ city: 'new_york', timezone: 'America/New_York' });
    });

    it('S3 second run: inserted 0, updated 0 (all 8 unchanged), still 8 documents', async () => {
      const r = await seed.seedAirports(OFFICIAL_DIR);
      expect(r).toMatchObject({ inserted: 0, updated: 0, unchanged: 8, skipped: [] });
      expect(await airports.countDocuments()).toBe(8);
    });

    it('S4 iataCode has a unique index (a second CAI is rejected by MongoDB)', async () => {
      const indexes = await airports.collection.indexes();
      expect(indexes.find((i) => i.key.iataCode === 1)).toMatchObject({ unique: true });
      await expect(
        airports.collection.insertOne({ iataCode: 'CAI', name: 'Copy', timezone: 'Africa/Cairo' }),
      ).rejects.toMatchObject({ code: 11000 });
    });

    it('S5 seedAll: airports run, countries/cities/attractions are TODO steps that skip with a message', async () => {
      const results = await seed.seedAll(OFFICIAL_DIR);
      expect(results.map((r) => [r.dataset, r.ran])).toEqual([
        ['countries', false],
        ['cities', false],
        ['airports', true],
        ['attractions', false],
      ]);
      expect(results[0].message).toBe('TODO: waiting for Countries.csv; skipped');
      expect(results[2]).toMatchObject({ inserted: 0, updated: 0, unchanged: 8 });
    });

    it('S6 a TODO dataset whose CSV appears is still skipped, with a different message', async () => {
      const dir = csvDir(HEADER);
      writeFileSync(join(dir, 'Cities.csv'), 'id,name\r\n');
      expect(seed.seedCities(dir).message).toBe("Cities.csv found, but its loader isn't written yet (TODO); skipped");
    });
  });

  // ---------------------------------------------------------------- bad rows
  describe('validation', () => {
    it('V1 bad rows are skipped with line numbers and reasons; good rows still load', async () => {
      const dir = csvDir(
        HEADER,
        'TST,Test Airport,test_city,eg,Africa/Cairo', //            2 ok (country uppercased)
        'XY,Too Short,cairo,EG,Africa/Cairo', //                   3 bad iata
        'BAD,Bad Zone,cairo,EG,Mars/Olympus_Mons', //               4 not a zone
        'OFS,Offset Zone,cairo,EG,+02:00', //                       5 offset, not IANA
        'NON,,cairo,EG,', //                                        6 name + zone missing
        'CTY,Bad City,New York,EGY,Africa/Cairo', //                7 city slug + country
        'TST,Duplicate,cairo,EG,Africa/Cairo', //                   8 duplicate
        'lhr,Heathrow Airport,london,GB,Europe/London', //          9 ok, lowercase iata (existing row)
      );
      const r = await seed.seedAirports(dir);
      expect(r.skipped).toEqual([
        { line: 3, reasons: ['iata_code "XY" must be 3 letters'] },
        { line: 4, reasons: ['time_zone "Mars/Olympus_Mons" is not a valid IANA time zone'] },
        { line: 5, reasons: ['time_zone "+02:00" is not a valid IANA time zone'] },
        { line: 6, reasons: ['name is required', 'time_zone is required'] },
        { line: 7, reasons: ['country_code "EGY" must be 2 letters', 'city_id "New York" must be a lowercase slug'] },
        { line: 8, reasons: ['duplicate iata_code TST (first on line 2)'] },
      ]);
      expect(r).toMatchObject({ inserted: 1, updated: 0, unchanged: 1 });
      expect(await airports.findOne({ iataCode: 'TST' }).lean()).toMatchObject({ country: 'EG', city: 'test_city' });
      for (const code of ['XY', 'BAD', 'OFS', 'NON', 'CTY']) expect(await airports.exists({ iataCode: code })).toBeNull();
      await airports.deleteOne({ iataCode: 'TST' });
    });

    it('V2 report() logs every skipped row and the counts', async () => {
      const r = await seed.seedAirports(csvDir(HEADER, 'XY,Too Short,cairo,EG,Africa/Cairo'));
      const lines: string[] = [];
      report([r], { log: (m: string) => lines.push(`LOG ${m}`), warn: (m: string) => lines.push(`WARN ${m}`) });
      expect(lines).toEqual([
        'WARN airports: skipped line 2: iata_code "XY" must be 3 letters',
        'LOG airports: inserted 0, updated 0, unchanged 0, skipped 1',
      ]);
    });

    it('V3 a changed CSV value updates that airport only; an emptied city is removed', async () => {
      const dir = csvDir(HEADER, 'CAI,Cairo Intl (renamed),,EG,Africa/Cairo', 'DXB,Dubai International Airport,dubai,AE,Asia/Dubai');
      expect(await seed.seedAirports(dir)).toMatchObject({ inserted: 0, updated: 1, unchanged: 1 });
      const cai = await airports.findOne({ iataCode: 'CAI' }).lean();
      expect(cai?.name).toBe('Cairo Intl (renamed)');
      expect(cai).not.toHaveProperty('city');
      // Restore the official values.
      expect(await seed.seedAirports(OFFICIAL_DIR)).toMatchObject({ updated: 1, unchanged: 7 });
    });

    it('V4 missing column -> the whole file is rejected, nothing written', async () => {
      const before = await airports.countDocuments();
      await expect(seed.seedAirports(csvDir('iata_code,name,city_id,country_code', 'ABC,X,cairo,EG'))).rejects.toThrow(
        new ReferenceFileError('Airports.csv is missing column(s): time_zone'),
      );
      expect(await airports.countDocuments()).toBe(before);
    });

    it('V5 missing file -> clear error', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'ref-seed-empty-'));
      tempDirs.push(dir);
      await expect(seed.seedAirports(dir)).rejects.toThrow(/Airports\.csv not found/);
    });

    it('V6 broken CSV (unclosed quote) -> the file is rejected', () => {
      expect(() => parseAirportsCsv(`${HEADER}\r\n"CAI,Cairo,cairo,EG,Africa/Cairo\r\n`)).toThrow(ReferenceFileError);
    });

    it('V7 header with BOM, extra spaces and upper-case names is accepted', () => {
      const { rows, skipped } = parseAirportsCsv('﻿ IATA_CODE , Name ,city_id,country_code,time_zone\r\nCAI , Cairo ,cairo,EG,Africa/Cairo\r\n');
      expect(skipped).toEqual([]);
      expect(rows).toEqual([{ iataCode: 'CAI', name: 'Cairo', city: 'cairo', country: 'EG', timezone: 'Africa/Cairo' }]);
    });

    it.each([
      ['Africa/Cairo', true],
      ['America/Argentina/Buenos_Aires', true],
      ['UTC', true],
      ['Etc/GMT+2', true],
      ['+02:00', false],
      ['Mars/Olympus_Mons', false],
      ['', false],
    ])('V8 isIanaTimeZone(%s) -> %s', (tz, ok) => expect(isIanaTimeZone(tz)).toBe(ok));
  });
});
