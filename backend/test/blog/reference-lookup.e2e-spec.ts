/**
 * What Member 3 binds to HOTEL_REFERENCE, on data loaded by the real seed from
 * backend/data/reference: ReferenceLookupService (read-only city/country
 * checks, validateDestination) and CurrencyService.currency (minor-unit digits).
 */
import { BadRequestException } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { getModelToken } from '@nestjs/mongoose';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import type { ReferencePort } from '../../src/hotels/hotel-dependencies';
import { CURRENCY_MINOR_UNITS } from '../../src/reference/currency';
import { CurrencyService } from '../../src/reference/currency.service';
import { ReferenceLookupService } from '../../src/reference/reference-lookup.service';
import { ReferenceModule } from '../../src/reference/reference.module';
import { City } from '../../src/reference/schemas/city.schema';
import { Country } from '../../src/reference/schemas/country.schema';
import { ReferenceSeedModule } from '../../src/reference/seed/reference-seed.module';
import { ReferenceSeedService } from '../../src/reference/seed/reference-seed.service';
import { createTestApp, TestContext } from './helpers';

const DATA_DIR = resolve(__dirname, '../../data/reference');
const SRC = resolve(__dirname, '../../src');
const UNKNOWN = '6735f0c2a1b2c3d4e5f60799';

describe('ReferenceLookupService (e2e)', () => {
  let ctx: TestContext;
  let lookup: ReferenceLookupService;
  let currencies: CurrencyService;
  let cities: Model<City>;
  let countries: Model<Country>;
  let ids: { cairo: string; paris: string; egypt: string; france: string };

  beforeAll(async () => {
    ctx = await createTestApp({ imports: [ReferenceSeedModule] });
    await ctx.app.get(ReferenceSeedService).seedAll(DATA_DIR);
    lookup = ctx.app.get(ReferenceLookupService);
    currencies = ctx.app.get(CurrencyService);
    cities = ctx.app.get(getModelToken(City.name));
    countries = ctx.app.get(getModelToken(Country.name));
    const idOf = async (m: Model<City> | Model<Country>, code: string) =>
      (await (m as Model<{ code: string }>).findOne({ code }).lean().orFail())._id.toString();
    ids = {
      cairo: await idOf(cities, 'cairo'),
      paris: await idOf(cities, 'paris'),
      egypt: await idOf(countries, 'EG'),
      france: await idOf(countries, 'FR'),
    };
  });
  afterAll(() => ctx.close());

  it('RL1 Cairo + Egypt -> ok with the city { id, code, name } and the country { id, code, name, currency }', async () => {
    const expected = {
      ok: true,
      city: { id: ids.cairo, code: 'cairo', name: 'Cairo' },
      country: { id: ids.egypt, code: 'EG', name: 'Egypt', currency: 'EGP' },
    };
    expect(await lookup.lookupCityInCountry(ids.cairo, ids.egypt)).toEqual(expected);
    // ObjectIds work the same as strings.
    expect(await lookup.lookupCityInCountry(new Types.ObjectId(ids.cairo), new Types.ObjectId(ids.egypt))).toEqual(expected);
    expect(await lookup.assertCityInCountry(ids.cairo, ids.egypt)).toEqual({ city: expected.city, country: expected.country });
    await expect(lookup.validateDestination(new Types.ObjectId(ids.cairo), new Types.ObjectId(ids.egypt))).resolves.toBeUndefined();
  });

  it('RL2 at most one query per collection', async () => {
    const cityFind = jest.spyOn(cities, 'findOne');
    const countryFind = jest.spyOn(countries, 'findOne');
    try {
      await lookup.lookupCityInCountry(ids.cairo, ids.egypt);
      expect([cityFind.mock.calls.length, countryFind.mock.calls.length]).toEqual([1, 1]);
      cityFind.mockClear();
      countryFind.mockClear();
      await lookup.lookupCityInCountry('abc', ids.egypt);
      expect([cityFind.mock.calls.length, countryFind.mock.calls.length]).toEqual([0, 0]);
    } finally {
      cityFind.mockRestore();
      countryFind.mockRestore();
    }
  });

  it.each([
    ['a malformed cityId', () => ['abc', ids.egypt], 'invalid_id', 'cityId and countryId must be valid ObjectIds'],
    ['a malformed countryId', () => [ids.cairo, '123'], 'invalid_id', 'cityId and countryId must be valid ObjectIds'],
    ['a missing city', () => [UNKNOWN, ids.egypt], 'city_not_found', 'City not found'],
    ['a missing country', () => [ids.cairo, UNKNOWN], 'country_not_found', 'Country not found'],
    ['a city in a different country (Paris + Egypt)', () => [ids.paris, ids.egypt], 'city_not_in_country', 'City does not belong to the selected country'],
  ])('RL3 %s -> { ok: false, reason: %s }; assertCityInCountry -> 400 with its message', async (_label, args, reason, message) => {
    const [cityId, countryId] = args();
    expect(await lookup.lookupCityInCountry(cityId, countryId)).toEqual({ ok: false, reason });
    const err = await lookup.assertCityInCountry(cityId, countryId).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect((err as BadRequestException).message).toBe(message);
  });

  it('RL4 validateDestination (HOTEL_REFERENCE) rejects Paris + Egypt with 400', async () => {
    await expect(
      lookup.validateDestination(new Types.ObjectId(ids.paris), new Types.ObjectId(ids.egypt)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('RL5 lookups never write: the collections are unchanged', async () => {
    const before = [await cities.countDocuments(), await countries.countDocuments()];
    await lookup.lookupCityInCountry(ids.cairo, ids.egypt);
    await lookup.lookupCityInCountry(ids.paris, ids.egypt);
    expect([await cities.countDocuments(), await countries.countDocuments()]).toEqual(before);
  });

  // ---------------------------------------------------------------- currency(code)
  it('RL7 every currency used by a seeded country has an ISO 4217 minor-units entry', async () => {
    const used = (await countries.distinct('currency')) as string[];
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((c) => !Object.hasOwn(CURRENCY_MINOR_UNITS, c))).toEqual([]);
    for (const code of used) expect(await currencies.currency(code)).toEqual({ code, minorUnitDigits: CURRENCY_MINOR_UNITS[code as keyof typeof CURRENCY_MINOR_UNITS] });
  });

  it.each([
    ['JPY', { code: 'JPY', minorUnitDigits: 0 }],
    ['EGP', { code: 'EGP', minorUnitDigits: 2 }],
    ['  jpy ', { code: 'JPY', minorUnitDigits: 0 }],
    ['egp', { code: 'EGP', minorUnitDigits: 2 }],
  ])('RL8 currency(%j) -> %j', async (code, expected) => expect(await currencies.currency(code)).toEqual(expected));

  it.each([
    ['CHF', 'Currency CHF is not supported'],
    ['usdx', 'Currency must be a 3-letter ISO 4217 code'],
    ['', 'Currency must be a 3-letter ISO 4217 code'],
    [42, 'Currency must be a 3-letter ISO 4217 code'],
  ])('RL9 currency(%j) -> 400 %s', async (code, message) => {
    const err = await currencies.currency(code).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect((err as BadRequestException).message).toBe(message);
  });

  it('RL10 the documented HOTEL_REFERENCE binding satisfies ReferencePort', async () => {
    const port: ReferencePort = {
      validateDestination: (cityId, countryId) => lookup.validateDestination(cityId, countryId),
      currency: (code) => currencies.currency(code),
    };
    await expect(port.validateDestination(new Types.ObjectId(ids.cairo), new Types.ObjectId(ids.egypt))).resolves.toBeUndefined();
    await expect(port.validateDestination(new Types.ObjectId(ids.paris), new Types.ObjectId(ids.egypt))).rejects.toBeInstanceOf(BadRequestException);
    expect(await port.currency('EGP')).toEqual({ code: 'EGP', minorUnitDigits: 2 });
  });

  it('RL6 ReferenceModule exports ReferenceLookupService and CurrencyService, and imports nothing from hotels/', () => {
    expect(Reflect.getMetadata(MODULE_METADATA.EXPORTS, ReferenceModule)).toEqual(expect.arrayContaining([ReferenceLookupService, CurrencyService]));

    // Follow every relative import from reference.module.ts.
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const [, spec] of readFileSync(file, 'utf8').matchAll(/from '(\.[^']+)'/g)) {
        visit(resolve(dirname(file), spec) + '.ts');
      }
    };
    visit(join(SRC, 'reference/reference.module.ts'));
    const files = [...seen].map((f) => f.slice(SRC.length + 1).replace(/\\/g, '/'));
    expect(files).toContain('reference/reference-lookup.service.ts');
    expect(files.filter((f) => /^(hotels|hotel-bookings|rooms)\//.test(f))).toEqual([]);
  });
});
