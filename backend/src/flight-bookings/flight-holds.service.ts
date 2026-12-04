import {
  BadRequestException,
  ConflictException,
  Injectable,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import type { Connection, Model } from 'mongoose';
import { AirlinesService } from '../airlines/airlines.service';
import type { FlightActor } from '../flights/flight-dependencies';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import {
  fareFor,
  HOLD_MINUTES,
  platformCurrency,
  seatsFor,
} from '../flights/flight-rules';
import { FlightsService } from '../flights/flights.service';
import { FlightStatus } from '../flights/schemas/flight.schema';
import { assertEmailVerified } from '../auth/guards/verified-user.guard';
import { CreateHoldDto, HoldResponseDto } from './dto/flight-hold.dto';
import {
  FlightHold,
  FlightHoldDocument,
  FlightHoldStatus,
  HoldLeg,
} from './schemas/flight-hold.schema';

function isDuplicateKey(err: unknown): boolean {
  return (err as { code?: number } | null)?.code === 11000;
}

const MINUTE = 60_000;

// FLT-22: a user cannot lock more seats than this many live holds allow.
export const MAX_ACTIVE_HOLDS_PER_USER = 5;

@Injectable()
export class FlightHoldsService implements OnModuleInit {
  private readonly logger = new Logger(FlightHoldsService.name);

  constructor(
    @InjectModel(FlightHold.name) private readonly holdModel: Model<FlightHold>,
    @InjectConnection() private readonly connection: Connection,
    private readonly flights: FlightsService,
    private readonly airlines: AirlinesService,
    private readonly inventory: FlightInventoryService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.holdModel.init();
  }

  static toResponse(h: FlightHoldDocument): HoldResponseDto {
    return {
      id: String(h._id),
      status: h.status,
      expiresAt: h.expiresAt,
      legs: h.legs.map((l) => ({
        flightId: String(l.flightId),
        cabinClass: l.cabinClass,
        seats: l.seats,
        priceMinor: l.priceMinor,
        fareMinor: l.fareMinor,
      })),
      passengers: {
        adults: h.passengers.adults,
        children: h.passengers.children,
        infants: h.passengers.infants,
      },
      fareTotalMinor: h.fareTotalMinor,
      currency: h.currency,
      bookingId: h.bookingId ? String(h.bookingId) : undefined,
    };
  }

  // FLT-22. All legs are reserved in one transaction: if any leg is full the
  // whole thing rolls back, so a round trip never holds just one direction.
  async createHold(dto: CreateHoldDto, actor: FlightActor): Promise<FlightHoldDocument> {
    assertEmailVerified(actor);
    const existing = await this.holdModel.findOne({
      userId: actor.userId,
      idempotencyKey: dto.idempotencyKey,
    });
    if (existing) return this.replay(existing, dto);

    const { adults, children, infants } = dto.passengers;
    if (infants > adults) throw new BadRequestException('There cannot be more infants than adults');

    const active = await this.holdModel.countDocuments({
      userId: actor.userId,
      status: FlightHoldStatus.ACTIVE,
      expiresAt: { $gt: new Date() },
    });
    if (active >= MAX_ACTIVE_HOLDS_PER_USER) {
      throw new HttpException(
        `You already have ${MAX_ACTIVE_HOLDS_PER_USER} active seat holds. Book or wait for one to expire before holding more.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const legs = await this.buildLegs(dto);
    try {
      return await this.connection.transaction(async (session) => {
        for (const leg of legs) {
          const ok = await this.inventory.hold(leg.flightId, leg.cabinClass, leg.seats, session);
          if (!ok) throw new ConflictException('Not enough seats left on the selected flight');
        }
        const [hold] = await this.holdModel.create(
          [
            {
              userId: actor.userId,
              legs,
              passengers: { adults, children, infants },
              fareTotalMinor: legs.reduce((sum, l) => sum + l.fareMinor, 0),
              currency: platformCurrency(),
              expiresAt: new Date(Date.now() + HOLD_MINUTES * MINUTE),
              idempotencyKey: dto.idempotencyKey,
            },
          ],
          { session },
        );
        return hold;
      });
    } catch (err) {
      if (isDuplicateKey(err)) {
        // another request with the same key finished first
        const winner = await this.holdModel.findOne({
          userId: actor.userId,
          idempotencyKey: dto.idempotencyKey,
        });
        if (winner) return this.replay(winner, dto);
      }
      throw err;
    }
  }

  async findOwnedHold(holdId: string, userId: Types.ObjectId): Promise<FlightHoldDocument> {
    const hold = await this.holdModel.findOne({ _id: holdId, userId });
    if (!hold) throw new NotFoundException('Hold not found');
    return hold;
  }

  // active -> converted, only while the hold is still alive
  convertHold(holdId: Types.ObjectId, bookingId: Types.ObjectId, session: ClientSession) {
    return this.holdModel.findOneAndUpdate(
      { _id: holdId, status: FlightHoldStatus.ACTIVE, expiresAt: { $gt: new Date() } },
      { $set: { status: FlightHoldStatus.CONVERTED, bookingId } },
      { returnDocument: 'after', session },
    );
  }

  // The status change decides who gives the seats back. Only the call that
  // flips active -> expired releases them, so running this twice (or on two
  // servers) releases once.
  async expireHold(holdId: Types.ObjectId | string, now = new Date()): Promise<boolean> {
    return this.connection.transaction(async (session) => {
      const hold = await this.holdModel.findOneAndUpdate(
        { _id: holdId, status: FlightHoldStatus.ACTIVE, expiresAt: { $lte: now } },
        { $set: { status: FlightHoldStatus.EXPIRED, releaseReason: 'expired' } },
        { returnDocument: 'after', session },
      );
      if (!hold) return false;
      await this.releaseLegs(hold.legs, session);
      return true;
    });
  }

  async releaseHold(holdId: Types.ObjectId | string, reason: string): Promise<boolean> {
    return this.connection.transaction(async (session) => {
      const hold = await this.holdModel.findOneAndUpdate(
        { _id: holdId, status: FlightHoldStatus.ACTIVE },
        { $set: { status: FlightHoldStatus.RELEASED, releaseReason: reason } },
        { returnDocument: 'after', session },
      );
      if (!hold) return false;
      await this.releaseLegs(hold.legs, session);
      return true;
    });
  }

  async expireDueHolds(now = new Date(), batch = 200): Promise<number> {
    const due = await this.holdModel
      .find({ status: FlightHoldStatus.ACTIVE, expiresAt: { $lte: now } }, { _id: 1 })
      .limit(batch)
      .lean();
    let count = 0;
    for (const { _id } of due) {
      // one bad record must not stop the others from being released
      try {
        if (await this.expireHold(_id, now)) count++;
      } catch (err) {
        this.logger.error(`Could not expire hold ${String(_id)}`, err as Error);
      }
    }
    return count;
  }

  async releaseActiveHoldsForFlight(flightId: Types.ObjectId): Promise<number> {
    const holds = await this.holdModel
      .find({ 'legs.flightId': flightId, status: FlightHoldStatus.ACTIVE }, { _id: 1 })
      .lean();
    let count = 0;
    for (const { _id } of holds) if (await this.releaseHold(_id, 'flight_cancelled')) count++;
    return count;
  }

  private async buildLegs(dto: CreateHoldDto): Promise<HoldLeg[]> {
    const counts = dto.passengers;
    const seats = seatsFor(counts);
    const legs: HoldLeg[] = [];
    let previous: Awaited<ReturnType<FlightsService['findById']>> | null = null;

    for (const input of dto.legs) {
      const flight = await this.flights.findById(input.flightId);
      if (flight.status !== FlightStatus.SCHEDULED || flight.departureUtc.getTime() <= Date.now()) {
        throw new ConflictException(`Flight ${flight.flightNumber} is not open for booking`);
      }
      await this.airlines.findActiveById(flight.airlineId);

      const cabin = flight.cabins.find((c) => c.cabinClass === input.cabinClass);
      if (!cabin) throw new BadRequestException(`Flight ${flight.flightNumber} has no ${input.cabinClass} cabin`);

      if (previous) {
        // return flight: reverse route, leaving after the outbound arrived
        const reverse =
          String(flight.originAirportId) === String(previous.destinationAirportId) &&
          String(flight.destinationAirportId) === String(previous.originAirportId);
        if (!reverse) throw new BadRequestException('The return flight must fly the reverse route');
        if (flight.departureUtc.getTime() <= previous.arrivalUtc.getTime()) {
          throw new BadRequestException('The return flight must leave after the outbound flight arrives');
        }
      }
      legs.push({
        flightId: flight._id,
        cabinClass: input.cabinClass,
        seats,
        priceMinor: cabin.priceMinor,
        fareMinor: fareFor(cabin.priceMinor, counts),
      });
      previous = flight;
    }
    return legs;
  }

  private async releaseLegs(legs: HoldLeg[], session: ClientSession): Promise<void> {
    for (const leg of legs) {
      await this.inventory.releaseHeld(leg.flightId, leg.cabinClass, leg.seats, session);
    }
  }

  private replay(hold: FlightHoldDocument, dto: CreateHoldDto): FlightHoldDocument {
    const same =
      hold.legs.length === dto.legs.length &&
      hold.legs.every(
        (l, i) => String(l.flightId) === dto.legs[i].flightId && l.cabinClass === dto.legs[i].cabinClass,
      ) &&
      hold.passengers.adults === dto.passengers.adults &&
      hold.passengers.children === dto.passengers.children &&
      hold.passengers.infants === dto.passengers.infants;
    if (!same) throw new ConflictException('This idempotencyKey was already used for a different request');
    return hold;
  }
}
