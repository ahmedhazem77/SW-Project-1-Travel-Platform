import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model } from 'mongoose';
import { Types } from 'mongoose';
import type { FlightActor } from '../flights/flight-dependencies';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { fareFor, HOLD_MINUTES } from '../flights/flight-rules';
import { FlightSearchService } from '../flights/flight-search.service';
import { FlightSearchQueryDto } from '../flights/dto/flight-search.dto';
import { FlightsService } from '../flights/flights.service';
import { allocateRefund, ledgerOf } from './flight-payments-ledger';
import type { PaymentPart } from './flight-payments-ledger';
import { FlightBookingsService } from './flight-bookings.service';
import type {
  ChangeFlightDto,
  ChangeOptionsQueryDto,
  ChangeOptionsResponseDto,
  ChangeQuoteDto,
  FlightChangeResponseDto,
} from './dto/flight-change.dto';
import {
  BookingAction,
  BookingLeg,
  ExtraBaggage,
  FlightBooking,
  FlightBookingDocument,
  FlightBookingStatus,
} from './schemas/flight-booking.schema';
import { FlightChange, FlightChangeDocument, FlightChangeStatus } from './schemas/flight-change.schema';
import { FlightSeatsService } from './flight-seats.service';

function isDuplicateKey(err: unknown): boolean {
  return (err as { code?: number } | null)?.code === 11000;
}

export type ChangeDisposition = 'confirmed' | 'already-confirmed' | 'late-payment-requires-compensation';

interface Prepared {
  newLeg: BookingLeg;
  baggage: ExtraBaggage[];
  fareDeltaMinor: number;
  baggageDeltaMinor: number;
  differenceMinor: number;
  availableSeats: number;
}

// FLT-27: move one leg of a confirmed booking to another flight of the same
// route and cabin. The new seats are held first. A change that costs more
// waits (seats held, 10 minutes) for the difference to be paid through
// Payments; one that costs the same or less is applied at once and the
// difference goes back through a refund request.
@Injectable()
export class FlightChangesService {
  private readonly logger = new Logger(FlightChangesService.name);

  constructor(
    @InjectModel(FlightChange.name) private readonly changeModel: Model<FlightChange>,
    @InjectModel(FlightBooking.name) private readonly bookingModel: Model<FlightBooking>,
    @InjectConnection() private readonly connection: Connection,
    private readonly bookings: FlightBookingsService,
    private readonly flights: FlightsService,
    private readonly inventory: FlightInventoryService,
    private readonly seatLocks: FlightSeatsService,
    private readonly search: FlightSearchService,
  ) {}

  static toResponse(c: FlightChangeDocument, quote?: ChangeQuoteDto): FlightChangeResponseDto {
    const newLegPriceMinor = c.newLeg.fareMinor + c.newLeg.baggageMinor;
    const pending = c.status === FlightChangeStatus.PENDING_PAYMENT;
    return {
      id: String(c._id),
      status: c.status,
      bookingId: String(c.bookingId),
      legIndex: c.legIndex,
      quote: quote ?? {
        flightId: String(c.newLeg.flightId),
        flightNumber: c.newLeg.flightNumber,
        airlineName: c.newLeg.airlineName,
        departureUtc: c.newLeg.departureUtc,
        arrivalUtc: c.newLeg.arrivalUtc,
        cabinClass: c.newLeg.cabinClass,
        newLegPriceMinor,
        currentLegPriceMinor: newLegPriceMinor - c.differenceMinor,
        differenceMinor: c.differenceMinor,
        currency: c.currency,
      },
      paymentDeadline: c.paymentDeadline,
      policiesAccepted: Boolean(c.acceptedPolicy?.acceptedAt),
      paymentRequired: pending
        ? { bookingType: 'flight', bookingId: String(c._id), amountMinor: c.differenceMinor, currency: c.currency }
        : undefined,
    };
  }

  // ------------------------------------------------------------ quote

  private async prepare(booking: FlightBookingDocument, legIndex: number, newFlightId: string): Promise<Prepared> {
    if (booking.status !== FlightBookingStatus.CONFIRMED) {
      throw new ConflictException(`Only a confirmed booking can be changed, this one is ${booking.status}`);
    }
    const old = booking.legs[legIndex];
    if (!old) throw new BadRequestException(`legIndex ${legIndex} does not exist`);
    if (old.departureUtc.getTime() <= Date.now()) throw new ConflictException('This flight has already departed');
    if (String(old.flightId) === newFlightId) throw new ConflictException('The booking is already on this flight');

    const flight = await this.flights.findById(newFlightId);
    if (
      String(flight.originAirportId) !== String(old.origin.airportId) ||
      String(flight.destinationAirportId) !== String(old.destination.airportId)
    ) {
      throw new ConflictException('The new flight must fly the same route');
    }
    const cabin = flight.cabins.find((c) => c.cabinClass === old.cabinClass);
    if (!cabin) throw new ConflictException(`The new flight has no ${old.cabinClass} cabin`);
    if (flight.departureUtc.getTime() <= Date.now()) throw new ConflictException('The new flight has already departed');
    if (cabin.availableSeats < old.seats) throw new ConflictException('Not enough free seats on the new flight');

    const newLeg = await this.bookings.buildLeg(flight._id, old.cabinClass, old.seats, fareFor(cabin.priceMinor, booking.passengerCounts));
    const other = booking.legs[1 - legIndex];
    if (other && (legIndex === 0 ? newLeg.arrivalUtc >= other.departureUtc : newLeg.departureUtc <= other.arrivalUtc)) {
      throw new ConflictException('The new flight does not fit with the other flight of this round trip');
    }

    const baggage: ExtraBaggage[] = [];
    let legBaggage = 0;
    for (const x of booking.baggage) {
      if (x.legIndex !== legIndex) {
        baggage.push({ passengerIndex: x.passengerIndex, legIndex: x.legIndex, extraBags: x.extraBags, priceMinor: x.priceMinor });
        continue;
      }
      if (x.extraBags > newLeg.policy.maxExtraBags) {
        throw new ConflictException(`The new airline allows at most ${newLeg.policy.maxExtraBags} extra bag(s)`);
      }
      const priceMinor = x.extraBags * newLeg.policy.extraBagPriceMinor;
      legBaggage += priceMinor;
      baggage.push({ passengerIndex: x.passengerIndex, legIndex: x.legIndex, extraBags: x.extraBags, priceMinor });
    }
    newLeg.baggageMinor = legBaggage;
    const fareDeltaMinor = newLeg.fareMinor - old.fareMinor;
    const baggageDeltaMinor = legBaggage - old.baggageMinor;
    return {
      newLeg,
      baggage,
      fareDeltaMinor,
      baggageDeltaMinor,
      differenceMinor: fareDeltaMinor + baggageDeltaMinor,
      availableSeats: cabin.availableSeats,
    };
  }

  private static quoteOf(booking: FlightBookingDocument, legIndex: number, p: Prepared): ChangeQuoteDto {
    const old = booking.legs[legIndex];
    return {
      flightId: String(p.newLeg.flightId),
      flightNumber: p.newLeg.flightNumber,
      airlineName: p.newLeg.airlineName,
      departureUtc: p.newLeg.departureUtc,
      arrivalUtc: p.newLeg.arrivalUtc,
      cabinClass: p.newLeg.cabinClass,
      availableSeats: p.availableSeats,
      newLegPriceMinor: p.newLeg.fareMinor + p.newLeg.baggageMinor,
      currentLegPriceMinor: old.fareMinor + old.baggageMinor,
      differenceMinor: p.differenceMinor,
      currency: booking.currency,
    };
  }

  // Same-route, same-cabin flights on a date, each with what the change would cost.
  async options(bookingId: string, actor: FlightActor, q: ChangeOptionsQueryDto): Promise<ChangeOptionsResponseDto> {
    const booking = await this.bookings.findOwned(bookingId, actor.userId);
    if (booking.status !== FlightBookingStatus.CONFIRMED) {
      throw new ConflictException(`Only a confirmed booking can be changed, this one is ${booking.status}`);
    }
    const leg = booking.legs[q.legIndex];
    if (!leg) throw new BadRequestException(`legIndex ${q.legIndex} does not exist`);
    const query = Object.assign(new FlightSearchQueryDto(), {
      origin: leg.origin.iataCode,
      destination: leg.destination.iataCode,
      departureDate: q.date,
      adults: booking.passengerCounts.adults,
      children: booking.passengerCounts.children,
      infants: booking.passengerCounts.infants,
      cabinClass: leg.cabinClass,
      limit: 20,
    });
    const found = await this.search.search(query);
    const items: ChangeQuoteDto[] = [];
    for (const item of found.outbound.items) {
      try {
        items.push(FlightChangesService.quoteOf(booking, q.legIndex, await this.prepare(booking, q.legIndex, item.flightId)));
      } catch (err) {
        if (!(err instanceof ConflictException)) throw err; // not changeable to: leave it out
      }
    }
    return { items };
  }

  // ------------------------------------------------------------ change

  async change(
    bookingId: string,
    actor: FlightActor,
    dto: ChangeFlightDto,
  ): Promise<{ change: FlightChangeDocument; booking: FlightBookingDocument; quote: ChangeQuoteDto }> {
    const booking = await this.bookings.findOwned(bookingId, actor.userId);
    const pending = await this.changeModel.findOne({ bookingId: booking._id, status: FlightChangeStatus.PENDING_PAYMENT });
    if (pending) {
      if (pending.paymentDeadline.getTime() > Date.now()) {
        throw new ConflictException('A change is waiting for payment. Pay it or cancel it first.');
      }
      await this.expire(pending._id, 'payment_timeout');
    }
    const p = await this.prepare(booking, dto.legIndex, dto.newFlightId);
    const changeId = new Types.ObjectId();

    try {
      await this.connection.transaction(async (session) => {
        if (!(await this.inventory.hold(p.newLeg.flightId, p.newLeg.cabinClass, p.newLeg.seats, session))) {
          throw new ConflictException('Not enough free seats on the new flight');
        }
        const [change] = await this.changeModel.create(
          [
            {
              _id: changeId,
              bookingId: booking._id,
              userId: actor.userId,
              legIndex: dto.legIndex,
              fromFlightId: booking.legs[dto.legIndex].flightId,
              newLeg: p.newLeg,
              baggage: p.baggage,
              differenceMinor: p.differenceMinor,
              fareDeltaMinor: p.fareDeltaMinor,
              baggageDeltaMinor: p.baggageDeltaMinor,
              currency: booking.currency,
              paymentDeadline: new Date(Date.now() + HOLD_MINUTES * 60_000),
            },
          ],
          { session },
        );
        // nothing to pay: apply now, in the same transaction as the hold
        if (p.differenceMinor <= 0 && !(await this.apply(change, session))) {
          throw new ConflictException('The booking changed meanwhile, please try again');
        }
      });
    } catch (err) {
      if (isDuplicateKey(err)) throw new ConflictException('A change is already waiting for payment');
      throw err;
    }
    return {
      change: (await this.changeModel.findById(changeId))!,
      booking: await this.bookings.findOwned(bookingId, actor.userId),
      quote: FlightChangesService.quoteOf(booking, dto.legIndex, p),
    };
  }

  // The leg is replaced, the seats on the old flight go back and the new ones
  // become booked, the price moves by the difference. Runs in the caller's
  // transaction; false when the booking is no longer what the change was made for.
  private async apply(change: FlightChangeDocument, session: ClientSession, paymentId?: string): Promise<boolean> {
    const booking = await this.bookingModel
      .findOne({ _id: change.bookingId, status: FlightBookingStatus.CONFIRMED })
      .session(session);
    const i = change.legIndex;
    if (!booking || String(booking.legs[i]?.flightId) !== String(change.fromFlightId)) return false;
    const marked = await this.changeModel.findOneAndUpdate(
      { _id: change._id, status: FlightChangeStatus.PENDING_PAYMENT },
      { $set: { status: FlightChangeStatus.APPLIED, ...(paymentId ? { paymentId } : {}) } },
      { session },
    );
    if (!marked) return false;

    const old = booking.legs[i];
    await this.inventory.confirmHeld(change.newLeg.flightId, change.newLeg.cabinClass, change.newLeg.seats, session);
    await this.inventory.releaseBooked(old.flightId, old.cabinClass, old.seats, session);

    let parts: PaymentPart[] = ledgerOf(booking);
    const actions: BookingAction[] = [this.bookings.action(booking._id, 'change-notification', `:${change._id}`)];
    if (paymentId) {
      parts.push({ paymentId, refId: change._id, amountMinor: change.differenceMinor, refundedMinor: 0 });
    } else if (change.differenceMinor < 0) {
      const alloc = allocateRefund(parts, -change.differenceMinor);
      parts = alloc.parts;
      alloc.shares.forEach((sh, n) =>
        actions.push(
          this.bookings.action(booking._id, 'refund-request', `:change-${change._id}${n ? `:${sh.paymentId}` : ''}`, {
            paymentId: sh.paymentId,
            amountMinor: sh.amountMinor,
            currency: booking.currency,
            refId: sh.refId,
          }),
        ),
      );
    }
    const updated = await this.bookingModel.findOneAndUpdate(
      {
        _id: booking._id,
        status: FlightBookingStatus.CONFIRMED,
        totalPriceMinor: booking.totalPriceMinor,
        [`legs.${i}.flightId`]: change.fromFlightId,
      },
      {
        $set: { [`legs.${i}`]: change.newLeg, baggage: change.baggage, payments: parts },
        $inc: {
          fareTotalMinor: change.fareDeltaMinor,
          baggageTotalMinor: change.baggageDeltaMinor,
          totalPriceMinor: change.differenceMinor,
        },
        $pull: { seats: { legIndex: i } },
        $push: {
          changes: { changeId: change._id, changedAt: new Date(), legIndex: i, fromLeg: old, differenceMinor: change.differenceMinor },
          actions: { $each: actions },
        },
      },
      { session },
    );
    if (!updated) return false;
    await this.seatLocks.releaseFor(booking._id, session, i);
    return true;
  }

  // pending -> expired and the held seats go back; once only. The payment the
  // user may have started is cancelled through the booking's action.
  async expire(changeId: Types.ObjectId | string, reason: string): Promise<boolean> {
    return this.connection.transaction(async (session) => {
      const change = await this.changeModel.findOneAndUpdate(
        { _id: changeId, status: FlightChangeStatus.PENDING_PAYMENT },
        { $set: { status: FlightChangeStatus.EXPIRED, expiryReason: reason } },
        { session },
      );
      if (!change) return false;
      await this.inventory.releaseHeld(change.newLeg.flightId, change.newLeg.cabinClass, change.newLeg.seats, session);
      await this.bookingModel.updateOne(
        { _id: change.bookingId },
        { $push: { actions: this.bookings.action(change.bookingId, 'expiry-intent-cancellation', `:change-${change._id}`, { refId: change._id }) } },
        { session },
      );
      return true;
    });
  }

  async abandon(bookingId: string, actor: FlightActor): Promise<FlightBookingDocument> {
    const booking = await this.bookings.findOwned(bookingId, actor.userId);
    const pending = await this.changeModel.findOne({ bookingId: booking._id, status: FlightChangeStatus.PENDING_PAYMENT });
    if (!pending) throw new NotFoundException('No change is waiting for payment');
    await this.expire(pending._id, 'abandoned');
    return booking;
  }

  async findOne(changeId: string, userId: Types.ObjectId): Promise<FlightChangeDocument> {
    return this.findOwnedChange(changeId, userId);
  }

  async pendingFor(bookingId: string, actor: FlightActor): Promise<FlightChangeDocument | null> {
    const booking = await this.bookings.findOwned(bookingId, actor.userId);
    return this.changeModel.findOne({
      bookingId: booking._id,
      status: FlightChangeStatus.PENDING_PAYMENT,
      paymentDeadline: { $gt: new Date() },
    });
  }

  async expireDue(now = new Date(), batch = 200): Promise<number> {
    const due = await this.changeModel
      .find({ status: FlightChangeStatus.PENDING_PAYMENT, paymentDeadline: { $lte: now } }, { _id: 1 })
      .limit(batch)
      .lean();
    let count = 0;
    for (const { _id } of due) {
      try {
        if (await this.expire(_id, 'payment_timeout')) count++;
      } catch (err) {
        this.logger.error(`Could not expire change ${String(_id)}`, err as Error);
      }
    }
    return count;
  }

  // -------------------------------------------- for Payments (the gateway)

  async isChange(id: string): Promise<boolean> {
    return (await this.changeModel.exists({ _id: id })) !== null;
  }

  private async findOwnedChange(id: string, userId: Types.ObjectId): Promise<FlightChangeDocument> {
    const change = await this.changeModel.findOne({ _id: id, userId });
    if (!change) throw new NotFoundException('Change not found');
    return change;
  }

  async getPolicies(changeId: string, userId: Types.ObjectId) {
    const c = await this.findOwnedChange(changeId, userId);
    return {
      bookingId: String(c._id),
      acceptedAt: c.acceptedPolicy.acceptedAt,
      legs: [{ flightNumber: c.newLeg.flightNumber, airlineName: c.newLeg.airlineName, ...FlightBookingsService.policyView(c.newLeg) }],
    };
  }

  async acceptPolicies(changeId: string, userId: Types.ObjectId): Promise<FlightChangeDocument> {
    const c = await this.findOwnedChange(changeId, userId);
    if (c.status !== FlightChangeStatus.PENDING_PAYMENT) {
      throw new ConflictException('Policies can only be accepted before payment');
    }
    const updated = await this.changeModel.findOneAndUpdate(
      { _id: c._id, status: FlightChangeStatus.PENDING_PAYMENT, 'acceptedPolicy.acceptedAt': null },
      {
        $set: {
          acceptedPolicy: {
            acceptedAt: new Date(),
            baggageVersions: [c.newLeg.policy.baggageVersion],
            cancellationVersions: [c.newLeg.policy.cancellationVersion],
          },
        },
      },
      { returnDocument: 'after' },
    );
    return updated ?? this.findOwnedChange(changeId, userId);
  }

  async getPayable(changeId: string, userId: Types.ObjectId) {
    const c = await this.findOwnedChange(changeId, userId);
    if (c.status !== FlightChangeStatus.PENDING_PAYMENT) throw new ConflictException(`Change is ${c.status}`);
    if (c.paymentDeadline.getTime() <= Date.now()) throw new ConflictException('The payment time has run out');
    if (!c.acceptedPolicy.acceptedAt) {
      throw new BadRequestException('Accept the baggage and cancellation policies before paying');
    }
    const booking = await this.bookings.findOwned(c.bookingId, userId);
    return {
      bookingId: String(c._id),
      bookingReference: booking.bookingReference,
      userId: String(userId),
      amountMinor: c.differenceMinor,
      currency: c.currency,
      paymentDeadline: c.paymentDeadline,
    };
  }

  // Only trusted payment code calls this, after Stripe is verified.
  async confirmPayment(input: {
    bookingId: string;
    ownerId: Types.ObjectId;
    paymentId: string;
    amountMinor: number;
    currency: string;
  }): Promise<ChangeDisposition> {
    const change = await this.findOwnedChange(input.bookingId, input.ownerId);
    if (change.status === FlightChangeStatus.APPLIED) {
      if (change.paymentId !== input.paymentId) {
        throw new ConflictException('This change is already paid with a different payment');
      }
      return 'already-confirmed';
    }
    if (change.status !== FlightChangeStatus.PENDING_PAYMENT) return 'late-payment-requires-compensation';
    if (change.paymentDeadline.getTime() <= Date.now()) {
      await this.expire(change._id, 'payment_timeout');
      return 'late-payment-requires-compensation';
    }
    if (input.amountMinor !== change.differenceMinor || input.currency.toUpperCase() !== change.currency) {
      throw new ConflictException('Paid amount does not match the change');
    }
    if (!change.acceptedPolicy.acceptedAt) throw new ConflictException('Policies were not accepted');

    const applied = await this.connection.transaction((session) => this.apply(change, session, input.paymentId));
    if (applied) return 'confirmed';
    // the booking moved on (cancelled, or already changed): free the seats and refund the payment
    await this.expire(change._id, 'booking_changed');
    const current = await this.changeModel.findById(change._id);
    return current?.status === FlightChangeStatus.APPLIED && current.paymentId === input.paymentId
      ? 'already-confirmed'
      : 'late-payment-requires-compensation';
  }
}
