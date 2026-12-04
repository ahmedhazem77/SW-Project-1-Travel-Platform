import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { AirportResponseDto } from './dto/flight.dto';
import { PaginationQueryDto, pageMeta } from './dto/pagination.dto';
import { Airport, AirportDocument } from '../reference/schemas/airport.schema';

export class AirportQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Matches code, name, city or country', example: 'cairo' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class AirportsService {
  constructor(@InjectModel(Airport.name) private readonly airportModel: Model<Airport>) {}

  static toResponse(a: AirportDocument): AirportResponseDto {
    return {
      id: String(a._id),
      iataCode: a.iataCode,
      name: a.name,
      city: a.city,
      country: a.country,
      timezone: a.timezone,
    };
  }

  // FLT-02
  async list(query: AirportQueryDto) {
    const filter: Record<string, unknown> = {};
    if (query.q) {
      const rx = new RegExp(escapeRegex(query.q.trim()), 'i');
      filter.$or = [{ iataCode: rx }, { name: rx }, { city: rx }, { country: rx }];
    }
    const [docs, total] = await Promise.all([
      this.airportModel
        .find(filter)
        .sort({ iataCode: 1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
      this.airportModel.countDocuments(filter),
    ]);
    return {
      items: docs.map((d) => AirportsService.toResponse(d)),
      meta: pageMeta(query.page, query.limit, total),
    };
  }

  // Accepts an airport id or a 3 letter IATA code.
  async resolve(idOrCode: string): Promise<AirportDocument> {
    const filter = /^[a-f\d]{24}$/i.test(idOrCode)
      ? { _id: idOrCode }
      : { iataCode: idOrCode.toUpperCase() };
    const airport = await this.airportModel.findOne(filter);
    if (!airport) throw new NotFoundException(`Airport "${idOrCode}" not found`);
    return airport;
  }

  async findByIds(ids: string[]): Promise<Map<string, AirportDocument>> {
    const docs = await this.airportModel.find({ _id: { $in: ids } });
    return new Map(docs.map((d) => [String(d._id), d]));
  }
}
