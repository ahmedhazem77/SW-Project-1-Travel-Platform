/**
 * Reference data read endpoints (GET /countries, /cities, /attractions,
 * /currencies) and the currency helpers for Member 5, on data loaded by the
 * real seed from backend/data/reference.
 */
import { Transform } from 'class-transformer';
import { plainToInstance } from 'class-transformer';
import { IsIn, validate } from 'class-validator';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Schema, Types } from 'mongoose';
import request from 'supertest';
import { CurrencyService } from '../../src/reference/currency.service';
import { SUPPORTED_CURRENCIES } from '../../src/reference/currency';
import { ReferenceSeedModule } from '../../src/reference/seed/reference-seed.module';
import { ReferenceSeedService } from '../../src/reference/seed/reference-seed.service';
import { parseCountriesCsv } from '../../src/reference/seed/place-rows';
import { createTestApp, TestContext } from './helpers';

const DATA_DIR = resolve(__dirname, '../../data/reference');

/** The DTO pattern documented for Member 5. */
class BudgetEntryLikeDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsIn(SUPPORTED_CURRENCIES)
  currency!: string;
}

describe('Reference data endpoints and currencies (e2e)', () => {
  let ctx: TestContext;
  let currencies: CurrencyService;

  beforeAll(async () => {
    ctx = await createTestApp({ imports: [ReferenceSeedModule] });
    await ctx.app.get(ReferenceSeedService).seedAll(DATA_DIR);
    currencies = ctx.app.get(CurrencyService);
  });
  afterAll(() => ctx.close());

  const get = (url: string) => request(ctx.http).get(`/api${url}`);

  // ---------------------------------------------------------------- GET /countries
  describe('GET /countries', () => {
    it('R1 public, paginated, sorted by name', async () => {
      const res = await get('/countries').expect(200);
      expect(res.body).toMatchObject({ page: 1, limit: 10, total: 8, totalPages: 1 });
      expect(res.body.data.map((c: { name: string }) => c.name)).toEqual([
        'Egypt', 'France', 'Germany', 'Japan', 'Saudi Arabia', 'United Arab Emirates', 'United Kingdom', 'United States',
      ]);
      expect(res.body.data[0]).toEqual({ id: expect.stringMatching(/^[a-f\d]{24}$/), code: 'EG', name: 'Egypt', currency: 'EGP' });
    });

    it('R2 q searches name or code, case-insensitive; page 2', async () => {
      expect((await get('/countries?q=united').expect(200)).body.total).toBe(3);
      expect((await get('/countries?q=jp').expect(200)).body.data.map((c: { code: string }) => c.code)).toEqual(['JP']);
      const p2 = (await get('/countries?page=2&limit=3').expect(200)).body;
      expect([p2.data.length, p2.totalPages, p2.data[0].name]).toEqual([3, 3, 'Japan']);
    });

    it('R3 regex characters in q are treated as text', () =>
      get('/countries?q=.*').expect(200).expect((res) => expect(res.body.total).toBe(0)));
  });

  // ---------------------------------------------------------------- GET /cities
  describe('GET /cities', () => {
    it('R4 each city includes its country { id, code, name }; ids match GET /countries', async () => {
      const eg = (await get('/countries?q=EG').expect(200)).body.data.find((c: { code: string }) => c.code === 'EG');
      const res = await get('/cities?country=eg').expect(200);
      expect(res.body.total).toBe(1);
      expect(res.body.data[0]).toEqual({
        id: expect.stringMatching(/^[a-f\d]{24}$/),
        code: 'cairo',
        name: 'Cairo',
        country: { id: eg.id, code: 'EG', name: 'Egypt' },
      });
    });

    it('R5 all 8 cities, sorted by name; q=new finds New York', async () => {
      const all = (await get('/cities').expect(200)).body;
      expect(all.total).toBe(8);
      expect(all.data[0].name).toBe('Cairo');
      expect((await get('/cities?q=new').expect(200)).body.data.map((c: { code: string }) => c.code)).toEqual(['new_york']);
    });

    it('R6 unknown country code -> empty page (200)', async () =>
      expect((await get('/cities?country=ZZ').expect(200)).body).toMatchObject({ data: [], total: 0 }));
  });

  // ---------------------------------------------------------------- GET /attractions
  describe('GET /attractions', () => {
    it('R7 each attraction includes its city { id, code, name }; ids match GET /cities', async () => {
      const ny = (await get('/cities?q=new_york').expect(200)).body.data[0];
      const res = await get('/attractions?city=NEW_YORK').expect(200);
      expect(res.body.data).toEqual([
        { id: expect.stringMatching(/^[a-f\d]{24}$/), code: 'att-4', name: 'Central Park', city: { id: ny.id, code: 'new_york', name: 'New York' } },
      ]);
    });

    it('R8 q=museum -> British Museum and Louvre Museum; UTF-8 names kept', async () => {
      expect((await get('/attractions?q=museum').expect(200)).body.data.map((a: { name: string }) => a.name)).toEqual([
        'British Museum',
        'Louvre Museum',
      ]);
      expect((await get('/attractions?city=frankfurt').expect(200)).body.data[0].name).toBe('Römerberg');
    });
  });

  // ---------------------------------------------------------------- bad queries
  it.each([
    ['/cities?country=EGY', 'country must be a 2-letter country code'],
    ['/attractions?city=New%20York', 'city must be an official city_id, e.g. new_york'],
    ['/countries?limit=11', 'limit must not be greater than 10'],
    ['/countries?sort=name', 'property sort should not exist'],
    [`/countries?q=${'x'.repeat(101)}`, 'q must be shorter than or equal to 100 characters'],
  ])('R9 %s -> 400', async (url, message) => {
    expect((await get(url).expect(400)).body.message).toContain(message);
  });

  // ---------------------------------------------------------------- currencies
  describe('currencies', () => {
    it('R10 GET /currencies: 7 currencies with the countries that use them', async () => {
      const res = await get('/currencies').expect(200);
      expect(res.body).toHaveLength(7);
      expect(res.body.find((c: { code: string }) => c.code === 'EUR')).toEqual({ code: 'EUR', countries: ['DE', 'FR'] });
      expect(res.body.map((c: { code: string }) => c.code)).toEqual([...SUPPORTED_CURRENCIES]);
    });

    it('paginates currencies without changing the array response', async () => {
      const first = await get('/currencies?page=1&limit=2').expect(200);
      const second = await get('/currencies?page=2&limit=2').expect(200);
      expect(first.body).toHaveLength(2);
      expect(second.body).toHaveLength(2);
      expect(first.headers['x-total-count']).toBe('7');
      expect(first.headers['x-total-pages']).toBe('4');
      expect(second.body[0].code).not.toBe(first.body[0].code);
      await get('/currencies?limit=11').expect(400);
    });

    it('R11 SUPPORTED_CURRENCIES equals the distinct currencies of Countries.csv (guards against drift)', () => {
      const { rows, skipped } = parseCountriesCsv(readFileSync(resolve(DATA_DIR, 'Countries.csv'), 'utf8'));
      expect(skipped).toEqual([]);
      expect([...new Set(rows.map((r) => r.currency))].sort()).toEqual([...SUPPORTED_CURRENCIES]);
    });

    it('R12 CurrencyService.supportedCurrencies() matches the constant', async () =>
      expect(await currencies.supportedCurrencies()).toEqual([...SUPPORTED_CURRENCIES]));

    it.each([
      ['EGP', true],
      [' eur ', true],
      ['usd', true],
      ['CHF', false],
      ['EU', false],
      ['EURO', false],
      ['', false],
      [null, false],
      [123, false],
    ])('R13 isSupportedCurrency(%j) -> %s', async (code, ok) => expect(await currencies.isSupportedCurrency(code)).toBe(ok));

    it.each([
      ['EGP', 0],
      [' jpy ', 0],
      ['CHF', 1],
      ['', 1],
    ])('R14 @IsIn(SUPPORTED_CURRENCIES) with the documented @Transform: %j -> %d error(s)', async (currency, errors) => {
      const dto = plainToInstance(BudgetEntryLikeDto, { currency });
      expect(await validate(dto)).toHaveLength(errors);
    });
  });

  // ---------------------------------------------------------------- Member 5 refs
  it("R15 a schema with ref: 'Country' / 'City' / 'Attraction' (like Member 5's) populates", async () => {
    const [eg, cairo, giza] = await Promise.all([
      ctx.db.collection('countries').findOne({ code: 'EG' }),
      ctx.db.collection('cities').findOne({ code: 'cairo' }),
      ctx.db.collection('attractions').findOne({ code: 'att-1' }),
    ]);
    const TripLike = ctx.db.model(
      'M5RefCheck',
      new Schema({
        countryIds: [{ type: Schema.Types.ObjectId, ref: 'Country' }],
        cityId: { type: Schema.Types.ObjectId, ref: 'City' },
        attractionId: { type: Schema.Types.ObjectId, ref: 'Attraction' },
      }),
    );
    const doc = await TripLike.create({ countryIds: [eg!._id], cityId: cairo!._id, attractionId: giza!._id });
    const found = await TripLike.findById(doc._id).populate(['countryIds', 'cityId', 'attractionId']).lean<{
      countryIds: { code: string }[];
      cityId: { code: string; country: Types.ObjectId };
      attractionId: { name: string };
    }>();
    expect([found!.countryIds[0].code, found!.cityId.code, found!.attractionId.name]).toEqual(['EG', 'cairo', 'Giza Pyramids and Sphinx']);
    expect(found!.cityId.country.toString()).toBe(eg!._id.toString());
  });
});
