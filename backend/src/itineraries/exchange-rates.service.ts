
import {
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  ExchangeRate,
  ExchangeRateDocument,
} from './schemas/exchange-rate.schema';

interface FxRatesResponse {
  success: boolean;
  base: string;
  date: string;
  rates: Record<string, number>;
}

@Injectable()
export class ExchangeRatesService {
  constructor(
    private readonly configService: ConfigService,
    @InjectModel(ExchangeRate.name)
    private readonly exchangeRateModel: Model<ExchangeRateDocument>,
  ) {}

  async getRates(
    baseCurrency: string,
  ): Promise<FxRatesResponse> {
    const base = baseCurrency.toUpperCase();
    const today = new Date().toISOString().slice(0, 10);

    const cachedToday =
      await this.exchangeRateModel
        .findOne({ baseCurrency: base, rateDate: today })
        .lean()
        .exec();
    if (cachedToday) {
      return {
        success: true,
        base,
        date: cachedToday.providerDate ?? cachedToday.rateDate,
        rates: cachedToday.rates,
      };
    }

    const apiKey = this.configService.get<string>(
      'FXRATES_API_KEY',
    );

    if (!apiKey) {
      return this.fallbackToLatest(base);
    }

    const url = new URL(
      'https://api.fxratesapi.com/latest',
    );

    url.searchParams.set('api_key', apiKey);
    url.searchParams.set('base', base);

    let data: FxRatesResponse;

    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        throw new Error('Exchange rate request failed');
      }

      data = (await response.json()) as FxRatesResponse;
    } catch {
      return this.fallbackToLatest(base);
    }

    if (
      !data.success ||
      data.base !== base ||
      !data.rates ||
      typeof data.rates !== 'object'
    ) {
      return this.fallbackToLatest(base);
    }

    const rateDate =
      /^\d{4}-\d{2}-\d{2}$/.test(data.date)
        ? data.date
        : today;
    await this.exchangeRateModel.findOneAndUpdate(
      { baseCurrency: base, rateDate: today },
      {
        baseCurrency: base,
        rateDate: today,
        providerDate: rateDate,
        rates: data.rates,
      },
      { upsert: true, new: true },
    ).exec();

    return data;
  }

  private async fallbackToLatest(
    baseCurrency: string,
  ): Promise<FxRatesResponse> {
    const cached =
      await this.exchangeRateModel
        .findOne({ baseCurrency })
        .sort({ rateDate: -1 })
        .lean()
        .exec();
    if (!cached) {
      throw new ServiceUnavailableException(
        'Currency conversion is unavailable and no cached rates exist',
      );
    }
    return {
      success: true,
      base: baseCurrency,
      date: cached.providerDate ?? cached.rateDate,
      rates: cached.rates,
    };
  }
}
