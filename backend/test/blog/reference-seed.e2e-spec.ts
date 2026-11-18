/**
 * Reference-data seed: countries, cities, airports, attractions. Runs
 * ReferenceSeedService (what `npm run seed:reference` runs) against an
 * in-memory MongoDB, using the real backend/data/reference CSVs and temporary
 * CSVs for the bad cases.
 */
import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Airport } from '../../src/reference/schemas/airport.schema';
import { Attraction } from '../../src/reference/schemas/attraction.schema';
import { City } from '../../src/reference/schemas/city.schema';
import { Country } from '../../src/reference/schemas/country.schema';
import { isIanaTimeZone, parseAirportsCsv, ReferenceFileError } from '../../src/reference/seed/airport-rows';
import { ReferenceSeedModule } from '../../src/reference/seed/reference-seed.module';
import { ReferenceSeedService } from '../../src/reference/seed/reference-seed.service';
import { report } from '../../src/reference/seed/seed-report';

const OFFICIAL_DIR = resolve(__dirname, '../../data/reference');
const AIRPORTS_HEADER = 'iata_code,name,city_id,country_code,time_zone';

type WithId<T> = T & { _id: Types.ObjectId };

describe('Reference seed (e2e)', () => {
  let mongo: MongoMemoryServer;
  let moduleRef: TestingModule;
  let seed: ReferenceSeedService;
  let countries: Model<Country>;
  let cities: Model<City>;
  let airports: Model<Airport>;
  let attractions: Model<Attraction>;
  const tempDirs: string[] = [];

  /** A temporary data folder with the given files. */
  const dataDir = (files: Record<string, string[]>) => {
    const dir = mkdtempSync(join(tmpdir(), 'ref-seed-'));
    tempDirs.push(dir);
    for (const [name, lines] of Object.entries(files)) writeFileSync(join(dir, name), lines.join('\r\n') + '\r\n');
    return dir;
  };
  const ids = async <T>(model: Model<T>) =>
    Object.fromEntries(
      (await model.find({}, { code: 1, iataCode: 1 }).lean<WithId<{ code?: string; iataCode?: string }>[]>()).map((d) => [
        d.code ?? d.iataCode,
        d._id.toString(),
      ]),
    );

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    moduleRef = await Test.createTestingModule({
      imports: [MongooseModule.forRoot(mongo.getUri('ref-seed-e2e')), ReferenceSeedModule],
    }).compile();
    await moduleRef.init();
    seed = moduleRef.get(ReferenceSeedService);
    countries = moduleRef.get(getModelToken(Country.name));
    cities = moduleRef.get(getModelToken(City.name));
    airports = moduleRef.get(getModelToken(Airport.name));
    attractions = moduleRef.get(getModelToken(Attraction.name));
  });
  afterAll(async () => {
    await moduleRef.close();
    await mongo.stop();
    for (const d of tempDirs) rmSync(d, { recursive: true, force: true });
  });

  // ---------------------------------------------------------------- official datasets
  describe('official CSVs', () => {
    let firstIds: Record<string, Record<string, string>>;

    it('O1 first run: 8 countries, 8 cities, 8 airports, 8 attractions; nothing skipped, no warnings', async () => {
      const results = await seed.seedAll(OFFICIAL_DIR);
      expect(results.map((r) => [r.dataset, r.inserted, r.updated, r.unchanged, r.skipped.length, r.warnings.length])).toEqual([
        ['countries', 8, 0, 0, 0, 0],
        ['cities', 8, 0, 0, 0, 0],
        ['airports', 8, 0, 0, 0, 0],
        ['attractions', 8, 0, 0, 0, 0],
      ]);
      firstIds = {
        countries: await ids(countries),
        cities: await ids(cities),
        airports: await ids(airports),
        attractions: await ids(attractions),
      };
    });

    it('O2 countries keep code, name and currency', async () => {
      expect(await countries.findOne({ code: 'EG' }, { _id: 0, __v: 0 }).lean()).toEqual({ code: 'EG', name: 'Egypt', currency: 'EGP' });
      expect(await countries.countDocuments({ currency: 'EUR' })).toBe(2); // France and Germany
    });

    it('O3 every city links to its country by code AND ObjectId', async () => {
      const all = await cities.find().lean<WithId<City>[]>();
      expect(all).toHaveLength(8);
      for (const c of all) expect(c.country.toString()).toBe(firstIds.countries[c.countryCode]);
      expect(await cities.findOne({ code: 'new_york' }).lean()).toMatchObject({ name: 'New York', countryCode: 'US' });
    });

    it('O4 every attraction links to its city by code AND ObjectId; UTF-8 name intact', async () => {
      const all = await attractions.find().lean<WithId<Attraction>[]>();
      expect(all).toHaveLength(8);
      for (const a of all) expect(a.city.toString()).toBe(firstIds.cities[a.cityCode]);
      expect(await attractions.findOne({ code: 'att-8' }).lean()).toMatchObject({ name: 'Römerberg', cityCode: 'frankfurt' });
    });

    it("O5 airports keep Member 2's field names", async () => {
      expect(await airports.findOne({ iataCode: 'CAI' }).lean()).toMatchObject({
        iataCode: 'CAI',
        name: 'Cairo International Airport',
        city: 'cairo',
        country: 'EG',
        timezone: 'Africa/Cairo',
      });
    });

    it('O6 second run: inserted 0, updated 0 everywhere, and every _id is unchanged', async () => {
      const results = await seed.seedAll(OFFICIAL_DIR);
      expect(results.map((r) => [r.dataset, r.inserted, r.updated, r.unchanged])).toEqual([
        ['countries', 0, 0, 8],
        ['cities', 0, 0, 8],
        ['airports', 0, 0, 8],
        ['attractions', 0, 0, 8],
      ]);
      expect(await ids(countries)).toEqual(firstIds.countries);
      expect(await ids(cities)).toEqual(firstIds.cities);
      expect(await ids(airports)).toEqual(firstIds.airports);
      expect(await ids(attractions)).toEqual(firstIds.attractions);
    });

    it('O7 unique indexes on the official codes; a duplicate is rejected by MongoDB', async () => {
      for (const [model, key] of [
        [countries, 'code'],
        [cities, 'code'],
        [attractions, 'code'],
        [airports, 'iataCode'],
      ] as const) {
        const idx = (await (model as Model<unknown>).collection.indexes()).find((i) => i.key[key] === 1);
        expect(idx).toMatchObject({ unique: true });
      }
      await expect(countries.collection.insertOne({ code: 'EG', name: 'Copy', currency: 'EGP' })).rejects.toMatchObject({ code: 11000 });
      expect((await cities.collection.indexes()).some((i) => i.key.country === 1)).toBe(true);
      expect((await attractions.collection.indexes()).some((i) => i.key.city === 1)).toBe(true);
    });

    it('O8 report() prints one counts line per dataset', async () => {
      const lines: string[] = [];
      report(await seed.seedAll(OFFICIAL_DIR), { log: (m: string) => lines.push(m), warn: (m: string) => lines.push(`WARN ${m}`) });
      expect(lines).toEqual([
        'countries: inserted 0, updated 0, unchanged 8, skipped 0',
        'cities: inserted 0, updated 0, unchanged 8, skipped 0',
        'airports: inserted 0, updated 0, unchanged 8, skipped 0',
        'attractions: inserted 0, updated 0, unchanged 8, skipped 0',
      ]);
    });
  });

  // ---------------------------------------------------------------- bad rows in the new datasets
  describe('countries, cities, attractions validation', () => {
    it('C1 countries: bad code, missing name, bad currency, duplicate -> skipped; good row loads', async () => {
      const dir = dataDir({
        'Countries.csv': [
          'code,name,currency',
          'tz,Testland,tzs', //       2 ok (uppercased)
          'TZA,Too Long,TZS', //      3 bad code
          'TY,,TYD', //               4 no name
          'TX,Testex,TEXT', //        5 bad currency
          'TZ,Testland Again,TZS', // 6 duplicate
        ],
      });
      const r = await seed.seedCountries(dir);
      expect(r.skipped).toEqual([
        { line: 3, reasons: ['code "TZA" must be 2 letters'] },
        { line: 4, reasons: ['name is required'] },
        { line: 5, reasons: ['currency "TEXT" must be 3 letters'] },
        { line: 6, reasons: ['duplicate code TZ (first on line 2)'] },
      ]);
      expect(r).toMatchObject({ inserted: 1, updated: 0 });
      expect(await countries.findOne({ code: 'TZ' }).lean()).toMatchObject({ name: 'Testland', currency: 'TZS' });
      await countries.deleteOne({ code: 'TZ' });
    });

    it('C2 cities: unknown country, bad slug, duplicate -> skipped with line numbers; good row linked', async () => {
      const dir = dataDir({
        'Cities.csv': [
          'city_id,name,country_code',
          'alexandria,Alexandria,eg', //   2 ok
          'atlantis,Atlantis,ZZ', //       3 unknown country
          'New York,New York,US', //      4 not a slug
          'alexandria,Alex Again,EG', //  5 duplicate
        ],
      });
      const r = await seed.seedCities(dir);
      expect(r.skipped).toEqual([
        { line: 3, reasons: ['country_code "ZZ" not found in countries'] },
        { line: 4, reasons: ['city_id "New York" must be a lowercase slug'] },
        { line: 5, reasons: ['duplicate city_id alexandria (first on line 2)'] },
      ]);
      expect(r).toMatchObject({ inserted: 1 });
      const eg = await countries.findOne({ code: 'EG' }).lean<WithId<Country>>();
      expect((await cities.findOne({ code: 'alexandria' }).lean())?.country.toString()).toBe(eg!._id.toString());
      await cities.deleteOne({ code: 'alexandria' });
    });

    it('C3 attractions: unknown city, bad id, missing name -> skipped; good row linked', async () => {
      const dir = dataDir({
        'Attractions.csv': [
          'attraction_id,name,city_id',
          'att-90,Khan el-Khalili,cairo', // 2 ok
          'att-91,Lost City,atlantis', //    3 unknown city
          'ATT 92,Bad Id,cairo', //          4 not a slug
          'att-93,,cairo', //                5 no name
        ],
      });
      const r = await seed.seedAttractions(dir);
      expect(r.skipped).toEqual([
        { line: 3, reasons: ['city_id "atlantis" not found in cities'] },
        { line: 4, reasons: ['attraction_id "ATT 92" must be a lowercase slug'] },
        { line: 5, reasons: ['name is required'] },
      ]);
      expect(r).toMatchObject({ inserted: 1 });
      expect(await attractions.findOne({ code: 'att-90' }).lean()).toMatchObject({ cityCode: 'cairo' });
      await attractions.deleteOne({ code: 'att-90' });
    });

    it('C4 a changed name updates that record only, keeping its _id', async () => {
      const before = (await countries.findOne({ code: 'EG' }).lean<WithId<Country>>())!._id.toString();
      const dir = dataDir({ 'Countries.csv': ['code,name,currency', 'EG,Arab Republic of Egypt,EGP', 'FR,France,EUR'] });
      expect(await seed.seedCountries(dir)).toMatchObject({ inserted: 0, updated: 1, unchanged: 1 });
      const eg = await countries.findOne({ code: 'EG' }).lean<WithId<Country>>();
      expect([eg!.name, eg!._id.toString()]).toEqual(['Arab Republic of Egypt', before]);
      await seed.seedCountries(OFFICIAL_DIR); // restore
    });

    it.each([
      ['Countries.csv', 'seedCountries', 'code,name', 'currency'],
      ['Cities.csv', 'seedCities', 'city_id,name', 'country_code'],
      ['Attractions.csv', 'seedAttractions', 'attraction_id,name', 'city_id'],
    ] as const)('C5 %s missing a column -> whole file rejected', async (file, method, header, missing) => {
      await expect(seed[method](dataDir({ [file]: [header, 'x,y'] }))).rejects.toThrow(
        new ReferenceFileError(`${file} is missing column(s): ${missing}`),
      );
    });

    it.each(['seedCountries', 'seedCities', 'seedAirports', 'seedAttractions'] as const)(
      'C6 %s with its file missing -> clear error',
      async (method) => {
        await expect(seed[method](dataDir({}))).rejects.toThrow(/\.csv not found in /);
      },
    );
  });

  // ---------------------------------------------------------------- airports
  describe('airports validation', () => {
    it('V1 bad rows are skipped with line numbers and reasons; good rows still load', async () => {
      const dir = dataDir({
        'Airports.csv': [
          AIRPORTS_HEADER,
          'TST,Test Airport,cairo,eg,Africa/Cairo', //           2 ok (country uppercased)
          'XY,Too Short,cairo,EG,Africa/Cairo', //               3 bad iata
          'BAD,Bad Zone,cairo,EG,Mars/Olympus_Mons', //          4 not a zone
          'OFS,Offset Zone,cairo,EG,+02:00', //                  5 offset, not IANA
          'NON,,cairo,EG,', //                                   6 name + zone missing
          'CTY,Bad City,New York,EGY,Africa/Cairo', //           7 city slug + country
          'TST,Duplicate,cairo,EG,Africa/Cairo', //              8 duplicate
          'lhr,Heathrow Airport,london,GB,Europe/London', //     9 ok, lowercase iata (existing row)
        ],
      });
      const r = await seed.seedAirports(dir);
      expect(r.skipped).toEqual([
        { line: 3, reasons: ['iata_code "XY" must be 3 letters'] },
        { line: 4, reasons: ['time_zone "Mars/Olympus_Mons" is not a valid IANA time zone'] },
        { line: 5, reasons: ['time_zone "+02:00" is not a valid IANA time zone'] },
        { line: 6, reasons: ['name is required', 'time_zone is required'] },
        { line: 7, reasons: ['country_code "EGY" must be 2 letters', 'city_id "New York" must be a lowercase slug'] },
        { line: 8, reasons: ['duplicate iata_code TST (first on line 2)'] },
      ]);
      expect(r).toMatchObject({ inserted: 1, updated: 0, unchanged: 1, warnings: [] });
      expect(await airports.findOne({ iataCode: 'TST' }).lean()).toMatchObject({ country: 'EG', city: 'cairo' });
      await airports.deleteOne({ iataCode: 'TST' });
    });

    it('V2 an airport whose city/country is not seeded loads, with warnings', async () => {
      const dir = dataDir({ 'Airports.csv': [AIRPORTS_HEADER, 'ATL,Atlantis Intl,atlantis,ZZ,UTC'] });
      const r = await seed.seedAirports(dir);
      expect(r).toMatchObject({ inserted: 1, skipped: [] });
      expect(r.warnings).toEqual(['ATL: city "atlantis" not found in cities', 'ATL: country "ZZ" not found in countries']);
      const lines: string[] = [];
      report([r], { log: (m: string) => lines.push(`LOG ${m}`), warn: (m: string) => lines.push(`WARN ${m}`) });
      expect(lines).toEqual([
        'WARN airports: warning: ATL: city "atlantis" not found in cities',
        'WARN airports: warning: ATL: country "ZZ" not found in countries',
        'LOG airports: inserted 1, updated 0, unchanged 0, skipped 0',
      ]);
      await airports.deleteOne({ iataCode: 'ATL' });
    });

    it('V3 a changed CSV value updates that airport only; an emptied city is removed', async () => {
      const dir = dataDir({
        'Airports.csv': [AIRPORTS_HEADER, 'CAI,Cairo Intl (renamed),,EG,Africa/Cairo', 'DXB,Dubai International Airport,dubai,AE,Asia/Dubai'],
      });
      expect(await seed.seedAirports(dir)).toMatchObject({ inserted: 0, updated: 1, unchanged: 1 });
      const cai = await airports.findOne({ iataCode: 'CAI' }).lean();
      expect(cai?.name).toBe('Cairo Intl (renamed)');
      expect(cai).not.toHaveProperty('city');
      expect(await seed.seedAirports(OFFICIAL_DIR)).toMatchObject({ updated: 1, unchanged: 7 }); // restore
    });

    it('V4 missing column -> the whole file is rejected, nothing written', async () => {
      const before = await airports.countDocuments();
      await expect(seed.seedAirports(dataDir({ 'Airports.csv': ['iata_code,name,city_id,country_code', 'ABC,X,cairo,EG'] }))).rejects.toThrow(
        new ReferenceFileError('Airports.csv is missing column(s): time_zone'),
      );
      expect(await airports.countDocuments()).toBe(before);
    });

    it('V5 broken CSV (unclosed quote) -> the file is rejected', () => {
      expect(() => parseAirportsCsv(`${AIRPORTS_HEADER}\r\n"CAI,Cairo,cairo,EG,Africa/Cairo\r\n`)).toThrow(ReferenceFileError);
    });

    it('V6 header with BOM, extra spaces and upper-case names is accepted', () => {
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
    ])('V7 isIanaTimeZone(%s) -> %s', (tz, ok) => expect(isIanaTimeZone(tz)).toBe(ok));
  });
});
