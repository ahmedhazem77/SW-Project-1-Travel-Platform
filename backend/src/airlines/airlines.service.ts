import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import type { FlightActor } from '../flights/flight-dependencies';
import { FlightDependencies } from '../flights/flight-dependencies';
import {
  AirlineResponseDto,
  BaggagePolicyDto,
  CancellationPolicyDto,
  CreateAirlineDto,
  UpdateAirlineDto,
} from './dto/airline.dto';
import {
  Airline,
  AirlineDocument,
  AirlineStatus,
} from './schemas/airline.schema';

function isDuplicateKey(err: unknown): boolean {
  return (err as { code?: number } | null)?.code === 11000;
}

@Injectable()
export class AirlinesService {
  constructor(
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    private readonly dependencies: FlightDependencies,
  ) {}

  static toResponse(a: AirlineDocument): AirlineResponseDto {
    return {
      id: String(a._id),
      name: a.name,
      code: a.code,
      logoUrl: a.logoUrl,
      status: a.status,
      baggagePolicy: {
        version: a.baggagePolicy.version,
        extraBagPriceMinor: a.baggagePolicy.extraBagPriceMinor,
        maxExtraBags: a.baggagePolicy.maxExtraBags,
      },
      cancellationPolicy: {
        version: a.cancellationPolicy.version,
        tiers: a.cancellationPolicy.tiers.map((t) => ({
          daysBeforeDeparture: t.daysBeforeDeparture,
          refundPercent: t.refundPercent,
        })),
      },
    };
  }

  async create(dto: CreateAirlineDto): Promise<AirlineDocument> {
    try {
      return await this.airlineModel.create({ ...dto, code: dto.code.toUpperCase() });
    } catch (err) {
      if (isDuplicateKey(err)) throw new ConflictException('Airline code already exists');
      throw err;
    }
  }

  async findById(id: string | Types.ObjectId): Promise<AirlineDocument> {
    const airline = await this.airlineModel.findById(id);
    if (!airline) throw new NotFoundException('Airline not found');
    return airline;
  }

  // Search and booking only deal with active airlines.
  async findActiveById(id: string | Types.ObjectId): Promise<AirlineDocument> {
    const airline = await this.findById(id);
    if (airline.status !== AirlineStatus.ACTIVE) {
      throw new ConflictException('This airline is not accepting bookings');
    }
    return airline;
  }

  async update(id: string, dto: UpdateAirlineDto, actor: FlightActor) {
    await this.dependencies.assertAirlineModerator(actor, new Types.ObjectId(id));
    const fields = { ...dto, ...(dto.code ? { code: dto.code.toUpperCase() } : {}) };
    if (!Object.keys(fields).length) throw new BadRequestException('Nothing to update');
    try {
      const airline = await this.airlineModel.findByIdAndUpdate(
        id,
        { $set: fields },
        { returnDocument: 'after', runValidators: true },
      );
      if (!airline) throw new NotFoundException('Airline not found');
      return airline;
    } catch (err) {
      if (isDuplicateKey(err)) throw new ConflictException('Airline code already exists');
      throw err;
    }
  }

  async putBaggagePolicy(id: string, dto: BaggagePolicyDto, actor: FlightActor) {
    await this.dependencies.assertAirlineModerator(actor, new Types.ObjectId(id));
    const airline = await this.airlineModel.findByIdAndUpdate(
      id,
      {
        $set: {
          'baggagePolicy.extraBagPriceMinor': dto.extraBagPriceMinor,
          'baggagePolicy.maxExtraBags': dto.maxExtraBags,
        },
        $inc: { 'baggagePolicy.version': 1 },
      },
      { returnDocument: 'after' },
    );
    if (!airline) throw new NotFoundException('Airline not found');
    return airline;
  }

  async putCancellationPolicy(id: string, dto: CancellationPolicyDto, actor: FlightActor) {
    await this.dependencies.assertAirlineModerator(actor, new Types.ObjectId(id));
    const days = dto.tiers.map((t) => t.daysBeforeDeparture);
    if (new Set(days).size !== days.length) {
      throw new BadRequestException('Each day threshold can only appear once');
    }
    const airline = await this.airlineModel.findByIdAndUpdate(
      id,
      {
        $set: { 'cancellationPolicy.tiers': dto.tiers },
        $inc: { 'cancellationPolicy.version': 1 },
      },
      { returnDocument: 'after' },
    );
    if (!airline) throw new NotFoundException('Airline not found');
    return airline;
  }

  // For Member 1's deactivate / reactivate routes (ACC-15).
  async setStatus(id: string, status: AirlineStatus): Promise<AirlineDocument> {
    const airline = await this.airlineModel.findByIdAndUpdate(
      id,
      { $set: { status } },
      { returnDocument: 'after' },
    );
    if (!airline) throw new NotFoundException('Airline not found');
    return airline;
  }

  /** Admin picker: airlines by name (active or not), at most 50. */
  async listNames(q?: string): Promise<{ id: string; name: string; active: boolean }[]> {
    const filter = q ? { name: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') } : {};
    const rows = await this.airlineModel.find(filter, { name: 1, status: 1 }).sort({ name: 1 }).limit(50).lean();
    return rows.map((r) => ({ id: r._id.toString(), name: r.name, active: r.status === AirlineStatus.ACTIVE }));
  }
}
