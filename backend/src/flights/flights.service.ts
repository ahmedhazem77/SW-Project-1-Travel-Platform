import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { AirlinesService } from '../airlines/airlines.service';
import { AirportsService } from './airports.service';
import {
  CabinResponseDto,
  CancelFlightDto,
  CreateCabinDto,
  CreateFlightDto,
  FlightResponseDto,
  UpdateCabinDto,
  UpdateFlightDto,
} from './dto/flight.dto';
import { FlightDependencies } from './flight-dependencies';
import type { FlightActor } from './flight-dependencies';
import { FlightEventsListener, PreviousSchedule } from './flight-events';
import { Cabin, Flight, FlightDocument, FlightStatus } from './schemas/flight.schema';
import { formatLocalIso, resolveLocalDateTime } from './time';

const MINUTE = 60_000;

function isDuplicateKey(err: unknown): boolean {
  return (err as { code?: number } | null)?.code === 11000;
}

@Injectable()
export class FlightsService implements OnModuleInit {
  private readonly logger = new Logger(FlightsService.name);
  private readonly listeners: FlightEventsListener[] = [];

  constructor(
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    private readonly airlines: AirlinesService,
    private readonly airports: AirportsService,
    private readonly dependencies: FlightDependencies,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.flightModel.init();
  }

  registerListener(listener: FlightEventsListener): void {
    this.listeners.push(listener);
  }

  async findById(id: string | Types.ObjectId): Promise<FlightDocument> {
    const flight = await this.flightModel.findById(id);
    if (!flight) throw new NotFoundException('Flight not found');
    return flight;
  }

  async findByIds(ids: (string | Types.ObjectId)[]): Promise<Map<string, FlightDocument>> {
    const docs = await this.flightModel.find({ _id: { $in: ids } });
    return new Map(docs.map((d) => [String(d._id), d]));
  }

  // FLT-03..06: the moderator's own flights, newest departure first
  async listForAirline(airlineId: string, actor: FlightActor, page: number, limit: number) {
    const id = new Types.ObjectId(airlineId);
    await this.dependencies.assertAirlineModerator(actor, id);
    const [docs, total] = await Promise.all([
      this.flightModel
        .find({ airlineId: id })
        .sort({ departureUtc: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      this.flightModel.countDocuments({ airlineId: id }),
    ]);
    const items = await Promise.all(docs.map((d) => this.toResponse(d)));
    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  // FLT-17
  async getDetails(id: string): Promise<FlightResponseDto> {
    return this.toResponse(await this.findById(id));
  }

  async toResponse(flight: FlightDocument): Promise<FlightResponseDto> {
    const [airline, airports] = await Promise.all([
      this.airlines.findById(flight.airlineId),
      this.airports.findByIds([String(flight.originAirportId), String(flight.destinationAirportId)]),
    ]);
    const origin = airports.get(String(flight.originAirportId));
    const destination = airports.get(String(flight.destinationAirportId));
    if (!origin || !destination) throw new NotFoundException('Airport of this flight is missing');
    return {
      id: String(flight._id),
      airline: { id: String(airline._id), name: airline.name, code: airline.code, logoUrl: airline.logoUrl },
      flightNumber: flight.flightNumber,
      origin: AirportsService.toResponse(origin),
      destination: AirportsService.toResponse(destination),
      departureUtc: flight.departureUtc,
      arrivalUtc: flight.arrivalUtc,
      departureLocal: formatLocalIso(flight.departureUtc, origin.timezone),
      arrivalLocal: formatLocalIso(flight.arrivalUtc, destination.timezone),
      durationMinutes: flight.durationMinutes,
      status: flight.status,
      cabins: flight.cabins.map((c) => FlightsService.cabinResponse(c)),
      policies: {
        baggageVersion: airline.baggagePolicy.version,
        extraBagPriceMinor: airline.baggagePolicy.extraBagPriceMinor,
        maxExtraBags: airline.baggagePolicy.maxExtraBags,
        cancellationVersion: airline.cancellationPolicy.version,
        cancellationTiers: airline.cancellationPolicy.tiers.map((t) => ({
          daysBeforeDeparture: t.daysBeforeDeparture,
          refundPercent: t.refundPercent,
        })),
      },
    };
  }

  static cabinResponse(c: Cabin): CabinResponseDto {
    return {
      id: String(c._id),
      cabinClass: c.cabinClass,
      totalSeats: c.totalSeats,
      availableSeats: c.availableSeats,
      heldSeats: c.heldSeats,
      bookedSeats: c.bookedSeats,
      priceMinor: c.priceMinor,
      freeBags: c.freeBags,
      maxBagKg: c.maxBagKg,
    };
  }

  // FLT-03
  async create(dto: CreateFlightDto, actor: FlightActor): Promise<FlightDocument> {
    const airlineId = new Types.ObjectId(dto.airlineId);
    await this.dependencies.assertAirlineModerator(actor, airlineId);
    await this.airlines.findById(airlineId);

    const [origin, destination] = await Promise.all([
      this.airports.resolve(dto.origin),
      this.airports.resolve(dto.destination),
    ]);
    if (String(origin._id) === String(destination._id)) {
      throw new BadRequestException('Origin and destination must be different airports');
    }
    const departureUtc = this.localTime('departureLocal', dto.departureLocal, origin.timezone);
    const arrivalUtc = this.localTime('arrivalLocal', dto.arrivalLocal, destination.timezone);
    this.assertSchedule(departureUtc, arrivalUtc);

    try {
      return await this.flightModel.create({
        airlineId,
        flightNumber: dto.flightNumber.toUpperCase(),
        originAirportId: origin._id,
        destinationAirportId: destination._id,
        departureUtc,
        arrivalUtc,
        departureLocalDate: formatLocalIso(departureUtc, origin.timezone).slice(0, 10),
        durationMinutes: Math.round((arrivalUtc.getTime() - departureUtc.getTime()) / MINUTE),
        cabins: [],
      });
    } catch (err) {
      if (isDuplicateKey(err)) {
        throw new ConflictException('This airline already has that flight number on that date');
      }
      throw err;
    }
  }

  // FLT-05: change times. Confirmed passengers get notified by the bookings module.
  async updateTimes(id: string, dto: UpdateFlightDto, actor: FlightActor): Promise<FlightDocument> {
    if (!dto.departureLocal && !dto.arrivalLocal) throw new BadRequestException('Nothing to update');
    const flight = await this.findById(id);
    await this.dependencies.assertAirlineModerator(actor, flight.airlineId);
    if (flight.status !== FlightStatus.SCHEDULED) {
      throw new ConflictException('Only scheduled flights can be edited');
    }
    const airports = await this.airports.findByIds([
      String(flight.originAirportId),
      String(flight.destinationAirportId),
    ]);
    const origin = airports.get(String(flight.originAirportId));
    const destination = airports.get(String(flight.destinationAirportId));
    if (!origin || !destination) throw new NotFoundException('Airport of this flight is missing');

    const departureUtc = dto.departureLocal
      ? this.localTime('departureLocal', dto.departureLocal, origin.timezone)
      : flight.departureUtc;
    const arrivalUtc = dto.arrivalLocal
      ? this.localTime('arrivalLocal', dto.arrivalLocal, destination.timezone)
      : flight.arrivalUtc;
    this.assertSchedule(departureUtc, arrivalUtc);

    const previous: PreviousSchedule = {
      departureUtc: flight.departureUtc,
      arrivalUtc: flight.arrivalUtc,
    };
    let updated: FlightDocument | null;
    try {
      updated = await this.flightModel.findOneAndUpdate(
        { _id: id, status: FlightStatus.SCHEDULED },
        {
          $set: {
            departureUtc,
            arrivalUtc,
            departureLocalDate: formatLocalIso(departureUtc, origin.timezone).slice(0, 10),
            durationMinutes: Math.round((arrivalUtc.getTime() - departureUtc.getTime()) / MINUTE),
          },
          $inc: { scheduleRevision: 1 },
        },
        { returnDocument: 'after' },
      );
    } catch (err) {
      if (isDuplicateKey(err)) {
        throw new ConflictException('This airline already has that flight number on that date');
      }
      throw err;
    }
    if (!updated) throw new ConflictException('Flight is no longer scheduled');

    for (const l of this.listeners) {
      try {
        await l.onScheduleChanged(updated, previous);
      } catch (err) {
        this.logger.error(`Schedule change handling failed for flight ${id}`, err as Error);
      }
    }
    return updated;
  }

  // FLT-06. Running it again on a cancelled flight repeats the cleanup, which
  // is safe, so a half finished cancellation can be retried.
  async cancel(id: string, dto: CancelFlightDto, actor: FlightActor) {
    const existing = await this.findById(id);
    await this.dependencies.assertAirlineModerator(actor, existing.airlineId);

    let flight = await this.flightModel.findOneAndUpdate(
      { _id: id, status: FlightStatus.SCHEDULED },
      { $set: { status: FlightStatus.CANCELLED, cancelledAt: new Date(), cancellationReason: dto.reason } },
      { returnDocument: 'after' },
    );
    if (!flight) {
      flight = await this.findById(id);
      if (flight.status !== FlightStatus.CANCELLED) {
        throw new ConflictException('This flight has already departed');
      }
    }
    const affected: Record<string, number> = {};
    for (const l of this.listeners) {
      const counts = await l.onFlightCancelled(flight);
      for (const [key, value] of Object.entries(counts)) affected[key] = (affected[key] ?? 0) + value;
    }
    return { flight, affected };
  }

  // FLT-04
  async addCabin(flightId: string, dto: CreateCabinDto, actor: FlightActor) {
    const flight = await this.findById(flightId);
    await this.dependencies.assertAirlineModerator(actor, flight.airlineId);
    if (flight.status !== FlightStatus.SCHEDULED) {
      throw new ConflictException('Only scheduled flights can be edited');
    }
    const updated = await this.flightModel.findOneAndUpdate(
      { _id: flightId, status: FlightStatus.SCHEDULED, 'cabins.cabinClass': { $ne: dto.cabinClass } },
      {
        $push: {
          cabins: {
            cabinClass: dto.cabinClass,
            totalSeats: dto.seats,
            availableSeats: dto.seats,
            heldSeats: 0,
            bookedSeats: 0,
            priceMinor: dto.priceMinor,
            freeBags: dto.freeBags,
            maxBagKg: dto.maxBagKg,
          },
        },
      },
      { returnDocument: 'after' },
    );
    if (!updated) throw new ConflictException(`This flight already has a ${dto.cabinClass} cabin`);
    return updated;
  }

  // FLT-04, FLT-05. A seat change moves availableSeats by the same amount and
  // is refused if that would take it below zero (held or booked seats).
  async updateCabin(flightId: string, cabinId: string, dto: UpdateCabinDto, actor: FlightActor) {
    const flight = await this.findById(flightId);
    await this.dependencies.assertAirlineModerator(actor, flight.airlineId);
    if (flight.status !== FlightStatus.SCHEDULED) {
      throw new ConflictException('Only scheduled flights can be edited');
    }
    const cabin = flight.cabins.id(cabinId);
    if (!cabin) throw new NotFoundException('Cabin not found');

    const set: Record<string, number> = {};
    if (dto.priceMinor !== undefined) set['cabins.$.priceMinor'] = dto.priceMinor;
    if (dto.freeBags !== undefined) set['cabins.$.freeBags'] = dto.freeBags;
    if (dto.maxBagKg !== undefined) set['cabins.$.maxBagKg'] = dto.maxBagKg;
    const delta = dto.seats === undefined ? 0 : dto.seats - cabin.totalSeats;
    if (!Object.keys(set).length && delta === 0) return flight;

    const update: Record<string, unknown> = {};
    if (Object.keys(set).length) update.$set = set;
    if (delta !== 0) update.$inc = { 'cabins.$.totalSeats': delta, 'cabins.$.availableSeats': delta };

    const updated = await this.flightModel.findOneAndUpdate(
      {
        _id: flightId,
        status: FlightStatus.SCHEDULED,
        cabins: {
          $elemMatch: {
            _id: new Types.ObjectId(cabinId),
            ...(delta < 0 ? { availableSeats: { $gte: -delta } } : {}),
          },
        },
      },
      update,
      { returnDocument: 'after' },
    );
    if (!updated) throw new ConflictException('Seats cannot go below the seats already held or booked');
    return updated;
  }

  // FLT-30: a flight is departed once its departure time has passed.
  async markDeparted(now = new Date()): Promise<void> {
    await this.flightModel.updateMany(
      { status: FlightStatus.SCHEDULED, departureUtc: { $lte: now } },
      { $set: { status: FlightStatus.DEPARTED } },
    );
  }

  // Reads a local time in the airport's zone. A time the clock skips, or shows
  // twice, is refused with a message that says what to do.
  private localTime(field: string, value: string, timeZone: string): Date {
    const result = resolveLocalDateTime(value, timeZone);
    if (result.ok) return result.utc;
    const reasons = {
      invalid: `${field} is not a real date and time`,
      nonexistent: `${field}: the clock in ${timeZone} skips that time (clocks go forward), pick another time`,
      ambiguous: `${field}: the clock in ${timeZone} shows that time twice (clocks go back), add the UTC offset, for example 2026-10-25T01:30+01:00`,
      offset_mismatch: `${field}: the UTC offset does not match that local time in ${timeZone}`,
    };
    throw new BadRequestException(reasons[result.reason]);
  }

  private assertSchedule(departureUtc: Date, arrivalUtc: Date): void {
    if (departureUtc.getTime() <= Date.now()) {
      throw new BadRequestException('Departure must be in the future');
    }
    if (arrivalUtc.getTime() <= departureUtc.getTime()) {
      throw new BadRequestException('Arrival must be after departure');
    }
  }
}
