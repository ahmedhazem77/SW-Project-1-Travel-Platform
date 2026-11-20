import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { jest } from '@jest/globals';

import { ExchangeRatesService } from './exchange-rates.service';
import { ExchangeRate } from './schemas/exchange-rate.schema';

interface CachedRates {
  baseCurrency: string;
  rateDate: string;
  providerDate?: string;
  rates: Record<string, number>;
}

interface RateQuery {
  lean(): { exec(): Promise<CachedRates | null> };
  sort(order: Record<string, number>): RateQuery;
}

describe('ExchangeRatesService', () => {
  const findOne = jest.fn<
    (filter: Record<string, unknown>) => RateQuery
  >();
  const findOneAndUpdate = jest.fn<
    (
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
      options: { upsert: boolean; new: boolean },
    ) => { exec(): Promise<unknown> }
  >();
  const originalFetch = global.fetch;

  const rateQuery = (value: CachedRates | null): RateQuery => ({
    lean: () => ({
      exec: async () => value,
    }),
    sort: () => rateQuery(value),
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  function createService() {
    return Test.createTestingModule({
      providers: [
        ExchangeRatesService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue('test-api-key'),
          },
        },
        {
          provide: getModelToken(ExchangeRate.name),
          useValue: { findOne, findOneAndUpdate },
        },
      ],
    }).compile().then((moduleRef) =>
      moduleRef.get(ExchangeRatesService),
    );
  }

  it('reuses a cache entry for the same UTC day', async () => {
    const today = new Date().toISOString().slice(0, 10);
    findOne.mockReturnValue(
      rateQuery({
        baseCurrency: 'EUR',
        rateDate: today,
        rates: { USD: 1.1 },
      }),
    );
    global.fetch = jest.fn<typeof fetch>();

    const service = await createService();
    const result = await service.getRates('EUR');

    expect(result.date).toBe(today);
    expect(result.rates).toEqual({ USD: 1.1 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('stores provider rates and avoids a second call for the cached day', async () => {
    const today = new Date().toISOString().slice(0, 10);
    findOne.mockReturnValue(rateQuery(null));
    findOneAndUpdate.mockReturnValue({
      exec: async () => ({}),
    });
    global.fetch = jest.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          base: 'EUR',
          date: today,
          rates: { USD: 1.12 },
        }),
        { status: 200 },
      ),
    );

    const service = await createService();
    const first = await service.getRates('EUR');

    expect(first.rates.USD).toBe(1.12);
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { baseCurrency: 'EUR', rateDate: today },
      expect.objectContaining({
        baseCurrency: 'EUR',
        rateDate: today,
        rates: { USD: 1.12 },
      }),
      { upsert: true, new: true },
    );

    findOne.mockReturnValue(
      rateQuery({
        baseCurrency: 'EUR',
        rateDate: today,
        rates: { USD: 1.12 },
      }),
    );
    jest.clearAllMocks();
    findOne.mockReturnValue(
      rateQuery({
        baseCurrency: 'EUR',
        rateDate: today,
        rates: { USD: 1.12 },
      }),
    );

    const second = await service.getRates('EUR');
    expect(second.rates.USD).toBe(1.12);
  });

  it('falls back to the latest cached rates when the provider is unavailable', async () => {
    findOne
      .mockReturnValueOnce(rateQuery(null))
      .mockReturnValueOnce(
        rateQuery({
          baseCurrency: 'EUR',
          rateDate: '2026-11-19',
          rates: { USD: 1.08 },
        }),
      );
    global.fetch = jest.fn<typeof fetch>().mockRejectedValue(
      new Error('provider unavailable'),
    );

    const service = await createService();
    const result = await service.getRates('EUR');

    expect(result.date).toBe('2026-11-19');
    expect(result.rates).toEqual({ USD: 1.08 });
  });
});
