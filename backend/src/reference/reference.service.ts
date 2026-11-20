import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { Paginated, skipFor, toPaginated } from '../common/pagination';
import {
  AttractionDto,
  AttractionsQueryDto,
  CitiesQueryDto,
  CityDto,
  CountryDto,
  ReferenceParentDto,
  ReferenceSearchQueryDto,
} from './dto/reference.dto';
import { Attraction } from './schemas/attraction.schema';
import { City } from './schemas/city.schema';
import { Country } from './schemas/country.schema';

type Parent = { _id: Types.ObjectId; code: string; name: string };

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** name or code contains q (case-insensitive). */
function searchFilter(q?: string): Record<string, unknown> {
  if (!q) return {};
  const rx = new RegExp(escapeRegex(q), 'i');
  return { $or: [{ name: rx }, { code: rx }] };
}

const parent = (p: Parent | null | undefined): ReferenceParentDto =>
  p ? { id: p._id.toString(), code: p.code, name: p.name } : (null as unknown as ReferenceParentDto);

/** Read-only lists of the seeded reference data, sorted by name. */
@Injectable()
export class ReferenceService {
  constructor(
    @InjectModel(Country.name) private readonly countries: Model<Country>,
    @InjectModel(City.name) private readonly cities: Model<City>,
    @InjectModel(Attraction.name) private readonly attractions: Model<Attraction>,
  ) {}

  async listCountries(query: ReferenceSearchQueryDto): Promise<Paginated<CountryDto>> {
    const filter = searchFilter(query.q);
    const [docs, total] = await Promise.all([
      this.countries
        .find(filter)
        .sort({ name: 1, _id: 1 })
        .skip(skipFor(query))
        .limit(query.limit)
        .lean<(Country & { _id: Types.ObjectId })[]>(),
      this.countries.countDocuments(filter),
    ]);
    const data = docs.map((d) => ({ id: d._id.toString(), code: d.code, name: d.name, currency: d.currency }));
    return toPaginated(data, total, query);
  }

  async listCities(query: CitiesQueryDto): Promise<Paginated<CityDto>> {
    const filter = { ...searchFilter(query.q), ...(query.country && { countryCode: query.country }) };
    const [docs, total] = await Promise.all([
      this.cities
        .find(filter)
        .sort({ name: 1, _id: 1 })
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('country', { code: 1, name: 1 })
        .lean<{ _id: Types.ObjectId; code: string; name: string; country: Parent }[]>(),
      this.cities.countDocuments(filter),
    ]);
    const data = docs.map((d) => ({ id: d._id.toString(), code: d.code, name: d.name, country: parent(d.country) }));
    return toPaginated(data, total, query);
  }

  async listAttractions(query: AttractionsQueryDto): Promise<Paginated<AttractionDto>> {
    const filter = { ...searchFilter(query.q), ...(query.city && { cityCode: query.city }) };
    const [docs, total] = await Promise.all([
      this.attractions
        .find(filter)
        .sort({ name: 1, _id: 1 })
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('city', { code: 1, name: 1 })
        .lean<{ _id: Types.ObjectId; code: string; name: string; city: Parent }[]>(),
      this.attractions.countDocuments(filter),
    ]);
    const data = docs.map((d) => ({ id: d._id.toString(), code: d.code, name: d.name, city: parent(d.city) }));
    return toPaginated(data, total, query);
  }
}
