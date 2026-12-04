import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { Model, PipelineStage } from 'mongoose';
import { AirlineStatus } from '../airlines/schemas/airline.schema';
import { AirportsService } from './airports.service';
import {
  FlightSearchItemDto,
  FlightSearchLegDto,
  FlightSearchQueryDto,
  FlightSearchResponseDto,
  FlightSortBy,
  SortOrder,
  TripType,
} from './dto/flight-search.dto';
import { pageMeta } from './dto/pagination.dto';
import { INFANT_FARE_PERCENT, seatsFor } from './flight-rules';
import { Cabin, Flight, FlightStatus } from './schemas/flight.schema';
import { AirportDocument } from '../reference/schemas/airport.schema';
import { formatLocalIso, isRealDate, localDayRangeUtc } from './time';

interface Row {
  _id: Types.ObjectId;
  flightNumber: string;
  departureUtc: Date;
  arrivalUtc: Date;
  durationMinutes: number;
  fromPriceMinor: number;
  cabins: (Cabin & { totalPriceMinor: number })[];
  airline: { _id: Types.ObjectId; name: string; code: string; logoUrl?: string };
}

const SORT_FIELD: Record<FlightSortBy, string> = {
  [FlightSortBy.PRICE]: 'fromPriceMinor',
  [FlightSortBy.DURATION]: 'durationMinutes',
  [FlightSortBy.DEPARTURE_TIME]: 'departureUtc',
};

// FLT-11, FLT-12, FLT-15. Exported so itineraries (Member 5) can reuse it.
@Injectable()
export class FlightSearchService {
  constructor(
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    private readonly airports: AirportsService,
  ) {}

  async search(q: FlightSearchQueryDto): Promise<FlightSearchResponseDto> {
    this.validate(q);
    const [origin, destination] = await Promise.all([
      this.airports.resolve(q.origin),
      this.airports.resolve(q.destination),
    ]);
    if (String(origin._id) === String(destination._id)) {
      throw new BadRequestException('Origin and destination must be different');
    }
    const response: FlightSearchResponseDto = {
      tripType: q.tripType,
      outbound: await this.searchLeg(q, origin, destination, q.departureDate),
    };
    if (q.tripType === TripType.ROUND_TRIP && q.returnDate) {
      response.inbound = await this.searchLeg(q, destination, origin, q.returnDate);
    }
    return response;
  }

  private validate(q: FlightSearchQueryDto): void {
    if (q.infants > q.adults) {
      throw new BadRequestException('There cannot be more infants than adults');
    }
    if (q.minPrice !== undefined && q.maxPrice !== undefined && q.minPrice > q.maxPrice) {
      throw new BadRequestException('minPrice cannot be higher than maxPrice');
    }
    if (!isRealDate(q.departureDate)) throw new BadRequestException('departureDate is not a real date');
    if (q.tripType === TripType.ROUND_TRIP) {
      if (!q.returnDate) throw new BadRequestException('returnDate is required for a round trip');
      if (!isRealDate(q.returnDate)) throw new BadRequestException('returnDate is not a real date');
      if (q.returnDate < q.departureDate) {
        throw new BadRequestException('returnDate cannot be before departureDate');
      }
    } else if (q.returnDate) {
      throw new BadRequestException('returnDate is only for round trips');
    }
  }

  private async searchLeg(
    q: FlightSearchQueryDto,
    from: AirportDocument,
    to: AirportDocument,
    localDate: string,
  ): Promise<FlightSearchLegDto> {
    const { start, end } = localDayRangeUtc(localDate, from.timezone);
    const now = new Date();
    const seats = seatsFor(q);
    const passengers = { adults: q.adults, children: q.children, infants: q.infants };

    const price: Record<string, number> = {};
    if (q.minPrice !== undefined) price.$gte = q.minPrice;
    if (q.maxPrice !== undefined) price.$lte = q.maxPrice;

    const seatCond: Record<string, unknown>[] = [{ $gte: ['$$c.availableSeats', seats] }];
    if (q.cabinClass) seatCond.push({ $eq: ['$$c.cabinClass', q.cabinClass] });

    const pipeline: PipelineStage[] = [
      {
        $match: {
          originAirportId: from._id,
          destinationAirportId: to._id,
          status: FlightStatus.SCHEDULED,
          departureUtc: { $gte: start > now ? start : now, $lt: end },
        },
      },
      {
        // keep only cabins with enough free seats, and work out the total fare
        $addFields: {
          cabins: {
            $map: {
              input: { $filter: { input: '$cabins', as: 'c', cond: { $and: seatCond } } },
              as: 'c',
              in: {
                $mergeObjects: [
                  '$$c',
                  {
                    totalPriceMinor: {
                      $add: [
                        { $multiply: ['$$c.priceMinor', passengers.adults + passengers.children] },
                        {
                          $multiply: [
                            { $floor: { $divide: [{ $multiply: ['$$c.priceMinor', INFANT_FARE_PERCENT] }, 100] } },
                            passengers.infants,
                          ],
                        },
                      ],
                    },
                  },
                ],
              },
            },
          },
        },
      },
      ...(Object.keys(price).length
        ? [
            {
              $addFields: {
                cabins: {
                  $filter: { input: '$cabins', as: 'c', cond: { $and: priceCond(price) } },
                },
              },
            } as PipelineStage,
          ]
        : []),
      { $match: { 'cabins.0': { $exists: true } } },
      { $addFields: { fromPriceMinor: { $min: '$cabins.totalPriceMinor' } } },
      { $lookup: { from: 'airlines', localField: 'airlineId', foreignField: '_id', as: 'airline' } },
      { $unwind: '$airline' },
      { $match: { 'airline.status': AirlineStatus.ACTIVE } },
      {
        $sort: {
          [SORT_FIELD[q.sortBy]]: q.sortOrder === SortOrder.DESC ? -1 : 1,
          departureUtc: 1,
          _id: 1,
        },
      },
      {
        $facet: {
          items: [{ $skip: (q.page - 1) * q.limit }, { $limit: q.limit }],
          total: [{ $count: 'n' }],
        },
      },
    ];

    const [res] = await this.flightModel.aggregate<{ items: Row[]; total: { n: number }[] }>(pipeline);
    const origin = AirportsService.toResponse(from);
    const destination = AirportsService.toResponse(to);

    const items: FlightSearchItemDto[] = (res?.items ?? []).map((r) => ({
      flightId: String(r._id),
      airline: { id: String(r.airline._id), name: r.airline.name, code: r.airline.code, logoUrl: r.airline.logoUrl },
      flightNumber: r.flightNumber,
      origin,
      destination,
      departureUtc: r.departureUtc,
      arrivalUtc: r.arrivalUtc,
      departureLocal: formatLocalIso(r.departureUtc, from.timezone),
      arrivalLocal: formatLocalIso(r.arrivalUtc, to.timezone),
      durationMinutes: r.durationMinutes,
      fromPriceMinor: r.fromPriceMinor,
      cabins: r.cabins.map((c) => ({
        cabinClass: c.cabinClass,
        availableSeats: c.availableSeats,
        priceMinor: c.priceMinor,
        totalPriceMinor: c.totalPriceMinor,
        freeBags: c.freeBags,
        maxBagKg: c.maxBagKg,
      })),
    }));
    return { items, meta: pageMeta(q.page, q.limit, res?.total[0]?.n ?? 0) };
  }
}

function priceCond(price: Record<string, number>): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  if (price.$gte !== undefined) out.push({ $gte: ['$$c.totalPriceMinor', price.$gte] });
  if (price.$lte !== undefined) out.push({ $lte: ['$$c.totalPriceMinor', price.$lte] });
  return out;
}
