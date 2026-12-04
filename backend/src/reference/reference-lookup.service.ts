import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import { City } from './schemas/city.schema';
import { Country } from './schemas/country.schema';

/** A cityId or countryId: a 24-hex string or an ObjectId. */
export type ReferenceId = string | Types.ObjectId;

export interface LookupCity {
  id: string;
  code: string;
  name: string;
}

export interface LookupCountry {
  id: string;
  code: string;
  name: string;
  currency: string;
}

export type CityCountryFailure = 'invalid_id' | 'city_not_found' | 'country_not_found' | 'city_not_in_country';

export type CityCountryResult =
  | { ok: true; city: LookupCity; country: LookupCountry }
  | { ok: false; reason: CityCountryFailure };

/** The 400 message for each failure. */
export const CITY_COUNTRY_MESSAGES: Readonly<Record<CityCountryFailure, string>> = {
  invalid_id: 'cityId and countryId must be valid ObjectIds',
  city_not_found: 'City not found',
  country_not_found: 'Country not found',
  city_not_in_country: 'City does not belong to the selected country',
};

function toObjectId(id: ReferenceId): Types.ObjectId | null {
  if (id instanceof Types.ObjectId) return id;
  return typeof id === 'string' && /^[a-f\d]{24}$/i.test(id) ? new Types.ObjectId(id) : null;
}

/**
 * Read-only city/country checks for other modules (exported by ReferenceModule).
 * Member 3 binds it to HOTEL_REFERENCE's validateDestination; other modules
 * never query the `cities` or `countries` collections themselves.
 * At most one query per collection, run in parallel.
 */
@Injectable()
export class ReferenceLookupService {
  constructor(
    @InjectModel(City.name) private readonly cities: Model<City>,
    @InjectModel(Country.name) private readonly countries: Model<Country>,
  ) {}

  /** Never throws for bad input: every outcome is a distinct result. */
  async lookupCityInCountry(cityId: ReferenceId, countryId: ReferenceId): Promise<CityCountryResult> {
    const cityOid = toObjectId(cityId);
    const countryOid = toObjectId(countryId);
    if (!cityOid || !countryOid) return { ok: false, reason: 'invalid_id' };

    const [city, country] = await Promise.all([
      this.cities.findById(cityOid, { code: 1, name: 1, country: 1 }).lean().exec(),
      this.countries.findById(countryOid, { code: 1, name: 1, currency: 1 }).lean().exec(),
    ]);
    if (!city) return { ok: false, reason: 'city_not_found' };
    if (!country) return { ok: false, reason: 'country_not_found' };
    if (!city.country.equals(country._id)) return { ok: false, reason: 'city_not_in_country' };

    return {
      ok: true,
      city: { id: city._id.toString(), code: city.code, name: city.name },
      country: { id: country._id.toString(), code: country.code, name: country.name, currency: country.currency },
    };
  }

  /** The match, or 400 BadRequestException with the message for the failure. */
  async assertCityInCountry(
    cityId: ReferenceId,
    countryId: ReferenceId,
  ): Promise<{ city: LookupCity; country: LookupCountry }> {
    const result = await this.lookupCityInCountry(cityId, countryId);
    if (!result.ok) throw new BadRequestException(CITY_COUNTRY_MESSAGES[result.reason]);
    return { city: result.city, country: result.country };
  }

  /** The city's code and name, or null for a malformed or unknown id. */
  async findCity(cityId: ReferenceId): Promise<LookupCity | null> {
    const oid = toObjectId(cityId);
    if (!oid) return null;
    const city = await this.cities.findById(oid).select('code name').lean().exec();
    return city ? { id: city._id.toString(), code: city.code, name: city.name } : null;
  }

  /** True when every id (duplicates ignored) is an existing country. */
  async allCountriesExist(countryIds: ReferenceId[]): Promise<boolean> {
    const oids = this.distinctObjectIds(countryIds);
    if (!oids) return false;
    const found = await this.countries.find({ _id: { $in: oids } }).select('_id').lean().exec();
    return found.length === oids.length;
  }

  /** True when every city exists and belongs to one of the given countries. */
  async allCitiesInCountries(cityIds: ReferenceId[], countryIds: ReferenceId[]): Promise<boolean> {
    const cityOids = this.distinctObjectIds(cityIds);
    const countryOids = this.distinctObjectIds(countryIds);
    if (!cityOids || !countryOids) return false;
    const found = await this.cities.find({ _id: { $in: cityOids } }).select('_id country').lean().exec();
    return (
      found.length === cityOids.length &&
      found.every((city) => countryOids.some((countryId) => countryId.equals(city.country)))
    );
  }

  /** Ids of the countries and cities whose name or code matches (for keyword search). */
  async searchIds(matcher: RegExp): Promise<{ countryIds: Types.ObjectId[]; cityIds: Types.ObjectId[] }> {
    const filter = { $or: [{ name: matcher }, { code: matcher }] };
    const [countries, cities] = await Promise.all([
      this.countries.find(filter).select('_id').lean().exec(),
      this.cities.find(filter).select('_id').lean().exec(),
    ]);
    return { countryIds: countries.map((c) => c._id), cityIds: cities.map((c) => c._id) };
  }

  private distinctObjectIds(ids: ReferenceId[]): Types.ObjectId[] | null {
    const oids = ids.map(toObjectId);
    if (oids.some((oid) => oid === null)) return null;
    const unique = new Map((oids as Types.ObjectId[]).map((oid) => [oid.toString(), oid]));
    return [...unique.values()];
  }

  /** Member 3's ReferencePort.validateDestination: resolves on a match, 400 otherwise. */
  async validateDestination(cityId: Types.ObjectId, countryId: Types.ObjectId): Promise<void> {
    await this.assertCityInCountry(cityId, countryId);
  }
}
