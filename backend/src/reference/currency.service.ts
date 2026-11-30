import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { CurrencyDto } from './dto/reference.dto';
import { Country } from './schemas/country.schema';

/**
 * Supported currencies, read from the seeded `countries` collection (the
 * official Countries.csv). Exported by ReferenceModule for other members, e.g.
 * Member 5 before saving a budget entry:
 *   if (!(await this.currencies.isSupportedCurrency(dto.currency))) throw new BadRequestException(...)
 */
@Injectable()
export class CurrencyService {
  constructor(@InjectModel(Country.name) private readonly countries: Model<Country>) {}

  /** Distinct currency codes, sorted, e.g. ['AED', 'EGP', 'EUR', ...]. */
  async supportedCurrencies(): Promise<string[]> {
    const codes = await this.countries.distinct('currency');
    return (codes as string[]).sort();
  }

  /** True if some country uses this currency. Case and surrounding spaces are ignored. */
  async isSupportedCurrency(code: unknown): Promise<boolean> {
    if (typeof code !== 'string' || !/^[A-Za-z]{3}$/.test(code.trim())) return false;
    return !!(await this.countries.exists({ currency: code.trim().toUpperCase() }));
  }

  /** Each currency with the countries that use it (GET /currencies). */
  async list(): Promise<CurrencyDto[]> {
    const rows = await this.countries
      .aggregate<{ _id: string; countries: string[] }>([
        { $group: { _id: '$currency', countries: { $addToSet: '$code' } } },
        { $sort: { _id: 1 } },
      ])
      .exec();
    return rows.map((r) => ({ code: r._id, countries: [...r.countries].sort() }));
  }
}
