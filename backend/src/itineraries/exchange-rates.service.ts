
import {
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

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
  ) {}

  async getRates(
    baseCurrency: string,
  ): Promise<FxRatesResponse> {
    const apiKey = this.configService.get<string>(
      'FXRATES_API_KEY',
    );

    if (!apiKey) {
      throw new ServiceUnavailableException(
        'Currency conversion is not configured',
      );
    }

    const url = new URL(
      'https://api.fxratesapi.com/latest',
    );

    url.searchParams.set('api_key', apiKey);
    url.searchParams.set('base', baseCurrency);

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
      throw new ServiceUnavailableException(
        'Exchange rate service is unavailable',
      );
    }

    if (
      !data.success ||
      data.base !== baseCurrency ||
      !data.rates ||
      typeof data.rates !== 'object'
    ) {
      throw new ServiceUnavailableException(
        'Invalid exchange rate response',
      );
    }

    return data;
  }
}
