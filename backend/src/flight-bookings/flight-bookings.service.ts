import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  NotImplementedException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ModuleRef } from '@nestjs/core';
import { randomInt } from 'node:crypto';
import { refundStatusOf } from '../refunds/refund-status';
import type { ClientSession, QueryFilter } from 'mongoose';
import { Types } from 'mongoose';
import type { Connection, Model } from 'mongoose';
import { assertEmailVerified } from '../auth/guards/verified-user.guard';
import { AirlinesService } from '../airlines/airlines.service';
import { AirportsService } from '../flights/airports.service';
import { pageMeta } from '../flights/dto/pagination.dto';
import { FlightDependencies } from '../flights/flight-dependencies';
import type { FlightActionKind, FlightActor } from '../flights/flight-dependencies';
import { FlightEventsListener, PreviousSchedule } from '../flights/flight-events';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import {
  ageOn,
  fareFor,
  PassengerCounts,
  passengerTypeFor,
  refundAmountFor,
  refundPercentFor,
} from '../flights/flight-rules';
import { FlightsService } from '../flights/flights.service';
import { CabinClass, FlightDocument, FlightStatus } from '../flights/schemas/flight.schema';
import { formatLocalIso } from '../flights/time';
import {
  BookingGroup,
  CancellationQuoteDto,
  CreateFlightBookingDto,
  ETicketResponseDto,
  ExtraBaggageInputDto,
  FlightBookingListQueryDto,
  FlightBookingResponseDto,
  ModeratorBookingListQueryDto,
  type ModeratorBookingStatus,
  ModeratorBookingsResponseDto,
  PassengerInputDto,
} from './dto/flight-booking.dto';
import { SeatSelectionService } from './seat-selection.service';
import { FlightHoldsService } from './flight-holds.service';
import {
  BookingAction,
  BookingLeg,
  CancelledBy,
  ExtraBaggage,
  FlightBooking,
  FlightBookingDocument,
  FlightBookingStatus,
} from './schemas/flight-booking.schema';
import { FlightHoldStatus } from './schemas/flight-hold.schema';

function isDuplicateKey(err: unknown): boolean {
  return (err as { code?: number } | null)?.code === 11000;
}

const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0, O, 1, I

export type ConfirmDisposition =
  | 'confirmed'
  | 'already-confirmed'
  | 'late-payment-requires-compensation';

export interface PayableBooking {
  bookingId: string;
  bookingReference: string;
  userId: string;
  amountMinor: number;
  currency: string;
  paymentDeadline: Date;
}

@Injectable()
export class FlightBookingsService implements OnModuleInit, FlightEventsListener {
  private readonly logger = new Logger(FlightBookingsService.name);

  constructor(
    @InjectModel(FlightBooking.name) private readonly bookingModel: Model<FlightBooking>,
    @InjectConnection() private readonly connection: Connection,
    private readonly holds: FlightHoldsService,
    private readonly flights: FlightsService,
    private readonly airlines: AirlinesService,
    private readonly airports: AirportsService,
    private readonly inventory: FlightInventoryService,
    private readonly dependencies: FlightDependencies,
    private readonly moduleRef: ModuleRef,
    private readonly seats: SeatSelectionService,
  ) {}

  async onModuleInit(): Promise<void> {
    // build the unique indexes before serving, so a clash stops startup
    await this.bookingModel.init();
    this.flights.registerListener(this);
  }

  // ------------------------------------------------------------ create

  // FLT-19, FLT-21: turn an active hold into a pending_payment booking.
  async createBooking(dto: CreateFlightBookingDto, actor: FlightActor): Promise<FlightBookingDocument> {
    assertEmailVerified(actor);
    const hold = await this.holds.findOwnedHold(dto.holdId, actor.userId);

    // same request sent twice: give back the booking from the first one
    const already = await this.bookingOfConvertedHold(hold);
    if (already) return already;
    if (hold.status !== FlightHoldStatus.ACTIVE || hold.expiresAt.getTime() <= Date.now()) {
      throw new ConflictException('This hold has expired, please search and hold again');
    }

    const legs: BookingLeg[] = [];
    for (const hl of hold.legs) {
      const flight = await this.flights.findById(hl.flightId);
      if (flight.status !== FlightStatus.SCHEDULED) {
        throw new ConflictException(`Flight ${flight.flightNumber} is not open for booking`);
      }
      legs.push(await this.buildLeg(flight, hl.cabinClass, hl.seats, hl.fareMinor));
    }

    const passengers = this.checkPassengers(dto.passengers, hold.passengers, legs[0].departureUtc);
    const baggage = this.priceBaggage(dto.baggage ?? [], passengers, legs);
    const fareTotalMinor = legs.reduce((sum, l) => sum + l.fareMinor, 0);
    const baggageTotalMinor = baggage.reduce((sum, b) => sum + b.priceMinor, 0);

    for (let attempt = 0; attempt < 5; attempt++) {
      const bookingId = new Types.ObjectId();
      try {
        return await this.connection.transaction(async (session) => {
          const converted = await this.holds.convertHold(hold._id, bookingId, session);
          if (!converted) throw new ConflictException('This hold has expired or was already used');
          const [created] = await this.bookingModel.create(
            [
              {
                _id: bookingId,
                userId: actor.userId,
                bookingReference: FlightBookingsService.reference(),
                holdId: hold._id,
                legs,
                passengerCounts: hold.passengers,
                passengers: passengers.map((p) => ({
                  type: p.type,
                  fullName: p.fullName.trim(),
                  dateOfBirth: p.dateOfBirth,
                  documentNumber: p.documentNumber.trim(),
                })),
                baggage,
                fareTotalMinor,
                baggageTotalMinor,
                totalPriceMinor: fareTotalMinor + baggageTotalMinor,
                currency: hold.currency,
                paymentDeadline: hold.expiresAt,
              },
            ],
            { session },
          );
          return created;
        });
      } catch (err) {
        const keys = (err as { keyPattern?: Record<string, unknown> }).keyPattern ?? {};
        if (isDuplicateKey(err) && 'bookingReference' in keys) continue; // reference clash, try another
        if (err instanceof ConflictException) {
          // a parallel request may have just created it
          const fresh = await this.holds.findOwnedHold(dto.holdId, actor.userId);
          const created = await this.bookingOfConvertedHold(fresh);
          if (created) return created;
        }
        throw err;
      }
    }
    throw new ConflictException('Could not create a booking reference, please try again');
  }

  // ------------------------------------------------------------ reads

  // FLT-25
  async listOwn(actor: FlightActor, q: FlightBookingListQueryDto) {
    const now = new Date();
    const upcomingLeg = { legs: { $elemMatch: { departureUtc: { $gt: now } } } };
    const filter: Record<string, unknown> = { userId: actor.userId };
    if (q.group === BookingGroup.CANCELLED) {
      filter.status = FlightBookingStatus.CANCELLED;
    } else if (q.group === BookingGroup.UPCOMING) {
      filter.status = { $in: [FlightBookingStatus.PENDING_PAYMENT, FlightBookingStatus.CONFIRMED] };
      Object.assign(filter, upcomingLeg);
    } else if (q.group === BookingGroup.PAST) {
      filter.$or = [
        { status: FlightBookingStatus.EXPIRED },
        { status: FlightBookingStatus.COMPLETED },
        { status: FlightBookingStatus.CONFIRMED, legs: { $not: upcomingLeg.legs } },
      ];
    }
    return this.page(filter, q.page, q.limit);
  }

  // For Member 1's admin booking list (ACC-17). Takes the same filters as their
  // QueryBookingsDto: status, a created-date range, and a page.
  /**
   * BON-01 (admin analytics): bookings confirmed in [from, to], grouped by the
   * airline of the first leg and currency. Cancelled bookings stay in: they were confirmed,
   * and their refunds are what the analytics subtract. Read-only.
   */
  async revenueByAirline(from: Date, to: Date) {
    const rows = await this.bookingModel.aggregate<{
      _id: { providerId: Types.ObjectId; currency: string };
      bookings: number;
      grossMinor: number;
      bookingIds: Types.ObjectId[];
    }>([
      {
        $match: {
          status: { $in: [FlightBookingStatus.CONFIRMED, FlightBookingStatus.COMPLETED, FlightBookingStatus.CANCELLED] },
          confirmedAt: { $gte: from, $lte: to },
        },
      },
      {
        $group: {
          _id: { providerId: { $arrayElemAt: ['$legs.airlineId', 0] }, currency: '$currency' },
          bookings: { $sum: 1 },
          grossMinor: { $sum: '$totalPriceMinor' },
          bookingIds: { $push: '$_id' },
        },
      },
      { $sort: { '_id.providerId': 1, '_id.currency': 1 } },
    ]);
    return rows.map((r) => ({
      providerId: r._id.providerId.toString(),
      currency: r._id.currency,
      bookings: r.bookings,
      grossMinor: r.grossMinor,
      bookingIds: r.bookingIds.map(String),
    }));
  }

  async listForAdmin(opts: {
    status?: string;
    userId?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }) {
    const filter: Record<string, unknown> = {};
    if (opts.status) {
      if (!(Object.values(FlightBookingStatus) as string[]).includes(opts.status)) {
        throw new BadRequestException(`status must be one of ${Object.values(FlightBookingStatus).join(', ')}`);
      }
      filter.status = opts.status;
    }
    if (opts.userId) filter.userId = new Types.ObjectId(opts.userId);
    const created: Record<string, Date> = {};
    if (opts.from) created.$gte = new Date(opts.from);
    if (opts.to) created.$lte = new Date(opts.to);
    if (Object.values(created).some((d) => Number.isNaN(d.getTime()))) {
      throw new BadRequestException('from and to must be valid dates');
    }
    if (Object.keys(created).length) filter.createdAt = created;
    return this.page(filter, opts.page ?? 1, opts.limit ?? 10);
  }

  // ACC-12: Member 1 blocks deleting an account that still has a confirmed
  // flight to take. "Upcoming" means at least one leg has not departed yet.
  async hasUpcomingConfirmedBookings(userId: string): Promise<boolean> {
    const found = await this.bookingModel.exists({
      userId: new Types.ObjectId(userId),
      status: FlightBookingStatus.CONFIRMED,
      legs: { $elemMatch: { departureUtc: { $gt: new Date() } } },
    } as QueryFilter<FlightBooking>);
    return !!found;
  }

  // Someone else's booking looks like a missing one.
  async findOwned(id: string | Types.ObjectId, userId: Types.ObjectId): Promise<FlightBookingDocument> {
    const booking = await this.bookingModel.findOne({ _id: id, userId });
    if (!booking) throw new NotFoundException('Booking not found');
    return booking;
  }

  // FLT-25: the booking in full, with the status of its refund (PAY-03).
  async viewOwned(id: string, userId: Types.ObjectId): Promise<FlightBookingResponseDto> {
    const booking = await this.findOwned(id, userId);
    const refundStatus = await refundStatusOf(this.moduleRef, 'flight', String(booking._id));
    const { seats } = await this.seats.forBooking(booking._id);
    return { ...FlightBookingsService.toResponse(booking), refundStatus, seats };
  }

  // FLT-23: only the data. Member 6 builds the PDF from it.
  async getETicket(id: string, actor: FlightActor): Promise<ETicketResponseDto> {
    const b = await this.findOwned(id, actor.userId);
    if (b.status !== FlightBookingStatus.CONFIRMED) {
      throw new ConflictException('An e-ticket is only available for confirmed bookings');
    }
    const view = FlightBookingsService.toResponse(b);
    return {
      bookingReference: b.bookingReference,
      passengers: view.passengers,
      legs: view.legs,
      baggage: view.baggage,
      totalPriceMinor: b.totalPriceMinor,
      currency: b.currency,
      confirmedAt: b.confirmedAt ?? b.updatedAt ?? new Date(),
      seats: (await this.seats.forBooking(b._id)).seats,
    };
  }

  // ------------------------------------------------------------ cancel

  // FLT-26: what the user would get back if they cancel now.
  async quoteCancellation(id: string, actor: FlightActor): Promise<CancellationQuoteDto> {
    const b = await this.findOwned(id, actor.userId);
    if (b.status === FlightBookingStatus.PENDING_PAYMENT) {
      return { bookingId: String(b._id), refundPercent: 0, refundAmountMinor: 0, currency: b.currency };
    }
    if (b.status !== FlightBookingStatus.CONFIRMED) {
      throw new ConflictException(`A ${b.status} booking has nothing to cancel`);
    }
    this.assertNotDeparted(b, 'cancelled');
    const percent = this.refundPercentOf(b, new Date());
    return {
      bookingId: String(b._id),
      refundPercent: percent,
      refundAmountMinor: refundAmountFor(b.totalPriceMinor, percent),
      currency: b.currency,
    };
  }

  // Cancelling twice is harmless: the second call just returns the booking.
  async cancelByUser(id: string, actor: FlightActor): Promise<FlightBookingDocument> {
    const booking = await this.findOwned(id, actor.userId);
    const now = new Date();

    if (booking.status === FlightBookingStatus.CANCELLED) return booking;
    if (booking.status === FlightBookingStatus.EXPIRED) {
      throw new ConflictException('This booking has expired');
    }
    if (booking.status === FlightBookingStatus.COMPLETED) {
      throw new ConflictException('A booking cannot be cancelled after departure');
    }
    if (booking.status === FlightBookingStatus.PENDING_PAYMENT) {
      const cancelled = await this.connection.transaction(async (session) => {
        const updated = await this.bookingModel.findOneAndUpdate(
          { _id: booking._id, status: FlightBookingStatus.PENDING_PAYMENT },
          {
            $set: {
              status: FlightBookingStatus.CANCELLED,
              cancellation: { cancelledAt: now, cancelledBy: CancelledBy.USER, refundPercent: 0, refundAmountMinor: 0 },
            },
            $push: { actions: this.action(booking._id, 'expiry-intent-cancellation') },
          },
          { returnDocument: 'after', session },
        );
        if (updated) {
          await this.releaseSeats(updated.legs, 'held', session);
          await this.seats.releaseForBooking(updated._id, session);
        }
        return updated;
      });
      return cancelled ?? this.findOwned(id, actor.userId);
    }

    this.assertNotDeparted(booking, 'cancelled');
    const result = await this.cancelConfirmed(booking, CancelledBy.USER, this.refundPercentOf(booking, now), now);
    return result.booking;
  }

  // ------------------------------------------------------ change flight

  // FLT-27: move a confirmed one-way booking to another flight on the same route and cabin.
  // Same fare: swap. Cheaper: swap and ask Payments to refund exactly the difference (through the
  // saved refund-request action). Dearer: the extra charge would need a second payment on a booking
  // that Payments allows one payment for, so it is refused (501) before anything changes.
  // New and old seats move in one transaction: any failure leaves the booking as it was.
  async changeFlight(id: string, newFlightId: string, actor: FlightActor): Promise<FlightBookingDocument> {
    const booking = await this.bookingModel.findById(id);
    if (!booking) throw new NotFoundException('Booking not found');
    if (!booking.userId.equals(actor.userId)) throw new NotFoundException('Booking not found');
    if (booking.status !== FlightBookingStatus.CONFIRMED) {
      throw new BadRequestException('Only a confirmed booking can change flight');
    }
    if (booking.legs.length !== 1) throw new BadRequestException('Only a one-way booking can change flight');
    const old = booking.legs[0];
    // repeating a request that already went through is harmless
    if (String(old.flightId) === newFlightId) return booking;
    this.assertNotDeparted(booking, 'changed');

    const flight = await this.flights.findById(newFlightId);
    if (
      String(flight.originAirportId) !== String(old.origin.airportId) ||
      String(flight.destinationAirportId) !== String(old.destination.airportId)
    ) {
      throw new BadRequestException('The new flight must fly the same route');
    }
    const cabin = flight.cabins.find((c) => c.cabinClass === old.cabinClass);
    if (String(flight.airlineId) !== String(old.airlineId)) {
      throw new BadRequestException('The new flight must be on the same airline, so the accepted policies stay the same');
    }
    if (!cabin) throw new BadRequestException(`Flight ${flight.flightNumber} has no ${old.cabinClass} cabin`);
    if (flight.status !== FlightStatus.SCHEDULED || flight.departureUtc.getTime() <= Date.now()) {
      throw new ConflictException(`Flight ${flight.flightNumber} is not open for booking`);
    }

    const fareMinor = fareFor(cabin.priceMinor, booking.passengerCounts);
    const diff = fareMinor - old.fareMinor;
    if (diff > 0) {
      throw new NotImplementedException(
        'Changing to a more expensive flight needs an extra payment, which Payments does not support yet',
      );
    }

    if (diff < 0 && !booking.paymentId) {
      throw new ConflictException('This booking has no payment to refund the difference to');
    }

    const leg = await this.buildLeg(flight, old.cabinClass, old.seats, fareMinor);
    // the new leg keeps the terms the user accepted, not the airline's current ones
    leg.policy = old.policy;
    leg.baggageMinor = old.baggageMinor;
    const actions: BookingAction[] = [];
    if (diff < 0) {
      // new id per change; the flightId condition below lets only one request push it
      actions.push(
        this.action(booking._id, 'refund-request', `:change:${new Types.ObjectId()}`, {
          paymentId: booking.paymentId!,
          amountMinor: -diff,
          currency: booking.currency,
        }),
      );
    }

    return this.connection.transaction(async (session) => {
      if (!(await this.inventory.hold(flight._id, old.cabinClass, old.seats, session))) {
        throw new ConflictException('Not enough seats left on the new flight');
      }
      await this.inventory.confirmHeld(flight._id, old.cabinClass, old.seats, session);
      const doc = await this.bookingModel.findOneAndUpdate(
        { _id: booking._id, status: FlightBookingStatus.CONFIRMED, 'legs.0.flightId': old.flightId },
        {
          $set: {
            legs: [leg],
            fareTotalMinor: booking.fareTotalMinor + diff,
            totalPriceMinor: booking.totalPriceMinor + diff,
          },
          ...(actions.length ? { $push: { actions: { $each: actions } } } : {}),
        },
        { returnDocument: 'after', session },
      );
      if (!doc) throw new ConflictException('The booking changed meanwhile, please try again');
      await this.inventory.releaseBooked(old.flightId, old.cabinClass, old.seats, session);
      await this.seats.releaseForBooking(booking._id, session);
      return doc;
    });
  }

  // ------------------------------------------- for Member 4 (payments)

  // PAY-02: the terms the user has to accept before paying.
  async getPolicies(bookingId: string, userId: Types.ObjectId) {
    const b = await this.findOwned(bookingId, userId);
    return {
      bookingId: String(b._id),
      acceptedAt: b.acceptedPolicy.acceptedAt,
      legs: b.legs.map((l) => ({
        flightNumber: l.flightNumber,
        airlineName: l.airlineName,
        ...FlightBookingsService.policyView(l),
      })),
    };
  }

  // PAY-02: stores the acceptance with a timestamp. The first acceptance stays.
  async acceptPolicies(bookingId: string, userId: Types.ObjectId): Promise<FlightBookingDocument> {
    const b = await this.findOwned(bookingId, userId);
    if (b.status !== FlightBookingStatus.PENDING_PAYMENT) {
      throw new ConflictException('Policies can only be accepted before payment');
    }
    const updated = await this.bookingModel.findOneAndUpdate(
      { _id: b._id, status: FlightBookingStatus.PENDING_PAYMENT, 'acceptedPolicy.acceptedAt': null },
      {
        $set: {
          acceptedPolicy: {
            acceptedAt: new Date(),
            baggageVersions: b.legs.map((l) => l.policy.baggageVersion),
            cancellationVersions: b.legs.map((l) => l.policy.cancellationVersion),
          },
        },
      },
      { returnDocument: 'after' },
    );
    return updated ?? this.findOwned(bookingId, userId);
  }

  // Call before creating the Stripe payment: owner, still pending, inside the
  // hold, policies accepted. Gives back the amount to charge.
  async getPayable(bookingId: string, userId: Types.ObjectId): Promise<PayableBooking> {
    const b = await this.findOwned(bookingId, userId);
    if (b.status !== FlightBookingStatus.PENDING_PAYMENT) throw new ConflictException(`Booking is ${b.status}`);
    if (b.paymentDeadline.getTime() <= Date.now()) throw new ConflictException('The payment time has run out');
    if (!b.acceptedPolicy.acceptedAt) {
      throw new BadRequestException('Accept the baggage and cancellation policies before paying');
    }
    return {
      bookingId: String(b._id),
      bookingReference: b.bookingReference,
      userId: String(b.userId),
      amountMinor: b.totalPriceMinor,
      currency: b.currency,
      paymentDeadline: b.paymentDeadline,
    };
  }

  // Only trusted payment code calls this, after Stripe is verified. There is
  // no public route for it. Repeating it with the same payment is harmless.
  // 'late-payment-requires-compensation' means money was taken for a booking
  // that can no longer be confirmed, so Payments has to refund it.
  async confirmPayment(input: {
    bookingId: string;
    ownerId: Types.ObjectId;
    paymentId: string;
    amountMinor: number;
    currency: string;
  }): Promise<{ booking: FlightBookingDocument; disposition: ConfirmDisposition }> {
    const booking = await this.findOwned(input.bookingId, input.ownerId);

    if (booking.status === FlightBookingStatus.CONFIRMED) {
      if (booking.paymentId !== input.paymentId) {
        throw new ConflictException('This booking is already paid with a different payment');
      }
      return { booking, disposition: 'already-confirmed' };
    }
    const late = () => ({ booking, disposition: 'late-payment-requires-compensation' as const });
    if (booking.status !== FlightBookingStatus.PENDING_PAYMENT) return late();
    if (booking.paymentDeadline.getTime() <= Date.now()) {
      await this.expireBooking(booking._id, 'payment_timeout');
      return { booking: await this.findOwned(input.bookingId, input.ownerId), disposition: 'late-payment-requires-compensation' };
    }
    if (input.amountMinor !== booking.totalPriceMinor || input.currency.toUpperCase() !== booking.currency) {
      throw new ConflictException('Paid amount does not match the booking');
    }
    if (!booking.acceptedPolicy.acceptedAt) throw new ConflictException('Policies were not accepted');

    const confirmed = await this.connection.transaction(async (session) => {
      const updated = await this.bookingModel.findOneAndUpdate(
        {
          _id: booking._id,
          status: FlightBookingStatus.PENDING_PAYMENT,
          paymentDeadline: { $gt: new Date() },
        },
        {
          $set: { status: FlightBookingStatus.CONFIRMED, confirmedAt: new Date(), paymentId: input.paymentId },
          $push: { actions: this.action(booking._id, 'confirmation-notification') },
        },
        { returnDocument: 'after', session },
      );
      if (updated) await this.confirmSeats(updated.legs, session);
      return updated;
    });
    if (confirmed) return { booking: confirmed, disposition: 'confirmed' };

    // lost a race with expiry or another confirmation
    const current = await this.findOwned(input.bookingId, input.ownerId);
    return current.status === FlightBookingStatus.CONFIRMED && current.paymentId === input.paymentId
      ? { booking: current, disposition: 'already-confirmed' }
      : { booking: current, disposition: 'late-payment-requires-compensation' };
  }

  // pending_payment -> expired and the seats go back. Only the call that
  // changes the status releases them, so it happens once.
  async expireBooking(bookingId: string | Types.ObjectId, reason: string): Promise<boolean> {
    return this.connection.transaction(async (session) => {
      const updated = await this.bookingModel.findOneAndUpdate(
        { _id: bookingId, status: FlightBookingStatus.PENDING_PAYMENT },
        {
          $set: { status: FlightBookingStatus.EXPIRED, expiredAt: new Date(), expiryReason: reason },
          $push: {
            actions: {
              $each: [
                this.action(bookingId, 'expiry-intent-cancellation'),
                this.action(bookingId, 'expiry-notification'),
              ],
            },
          },
        },
        { returnDocument: 'after', session },
      );
      if (!updated) return false;
      await this.releaseSeats(updated.legs, 'held', session);
      await this.seats.releaseForBooking(updated._id, session);
      return true;
    });
  }

  // GEN-11: confirmed bookings whose every leg has departed become completed.
  async completeDepartedBookings(now = new Date()): Promise<number> {
    const res = await this.bookingModel.updateMany(
      {
        status: FlightBookingStatus.CONFIRMED,
        legs: { $not: { $elemMatch: { departureUtc: { $gt: now } } } },
      } as QueryFilter<FlightBooking>,
      { $set: { status: FlightBookingStatus.COMPLETED } },
    );
    return res.modifiedCount;
  }

  async expireDueBookings(now = new Date(), batch = 200): Promise<number> {
    const due = await this.bookingModel
      .find({ status: FlightBookingStatus.PENDING_PAYMENT, paymentDeadline: { $lte: now } }, { _id: 1 })
      .limit(batch)
      .lean();
    let count = 0;
    for (const { _id } of due) {
      try {
        if (await this.expireBooking(_id, 'payment_timeout')) count++;
      } catch (err) {
        this.logger.error(`Could not expire booking ${String(_id)}`, err as Error);
      }
    }
    return count;
  }

  // ------------------------------------- moderator views (FLT-29)

  async listForFlight(flightId: string, actor: FlightActor, q: ModeratorBookingListQueryDto): Promise<ModeratorBookingsResponseDto> {
    const flight = await this.flights.findById(flightId);
    await this.dependencies.assertAirlineModerator(actor, flight.airlineId);
    const filter = {
      'legs.flightId': flight._id,
      status: { $in: [FlightBookingStatus.CONFIRMED, FlightBookingStatus.COMPLETED, FlightBookingStatus.CANCELLED] },
    } as QueryFilter<FlightBooking>;
    const [docs, total] = await Promise.all([
      this.bookingModel.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit),
      this.bookingModel.countDocuments(filter),
    ]);
    return {
      seatsRemaining: flight.cabins.map((c) => ({
        cabinClass: c.cabinClass,
        availableSeats: c.availableSeats,
        heldSeats: c.heldSeats,
        bookedSeats: c.bookedSeats,
      })),
      items: docs.map((b) => {
        const leg = b.legs.find((l) => String(l.flightId) === String(flight._id))!;
        return {
          bookingId: String(b._id),
          bookingReference: b.bookingReference,
          passengerNames: b.passengers.map((p) => p.fullName),
          cabinClass: leg.cabinClass,
          seats: leg.seats,
          status: b.status as ModeratorBookingStatus,
        };
      }),
      meta: pageMeta(q.page, q.limit, total),
    };
  }

  // FLT-29: CSV passenger list of the confirmed bookings on a flight.
  async passengerCsv(flightId: string, actor: FlightActor): Promise<{ filename: string; csv: string }> {
    const flight = await this.flights.findById(flightId);
    await this.dependencies.assertAirlineModerator(actor, flight.airlineId);
    const bookings = await this.bookingModel
      .find({
        'legs.flightId': flight._id,
        status: { $in: [FlightBookingStatus.CONFIRMED, FlightBookingStatus.COMPLETED] },
      } as QueryFilter<FlightBooking>)
      .sort({ bookingReference: 1 });

    const rows: string[][] = [['bookingReference', 'fullName', 'passengerType', 'documentNumber', 'cabin', 'extraBags']];
    for (const b of bookings) {
      const legIndex = b.legs.findIndex((l) => String(l.flightId) === String(flight._id));
      b.passengers.forEach((p, pi) => {
        const extra = b.baggage
          .filter((x) => x.passengerIndex === pi && x.legIndex === legIndex)
          .reduce((sum, x) => sum + x.extraBags, 0);
        rows.push([b.bookingReference, p.fullName, p.type, p.documentNumber, b.legs[legIndex].cabinClass, String(extra)]);
      });
    }
    return {
      filename: `passengers-${flight.flightNumber}-${flight.departureLocalDate}.csv`,
      csv: rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n',
    };
  }

  // -------------------------------------------- flight event handlers

  // FLT-06. Every step can be repeated safely.
  async onFlightCancelled(flight: FlightDocument): Promise<Record<string, number>> {
    const holdsReleased = await this.holds.releaseActiveHoldsForFlight(flight._id);

    const pending = await this.bookingModel
      .find({ 'legs.flightId': flight._id, status: FlightBookingStatus.PENDING_PAYMENT } as QueryFilter<FlightBooking>, { _id: 1 })
      .lean();
    let pendingBookingsExpired = 0;
    for (const { _id } of pending) if (await this.expireBooking(_id, 'flight_cancelled')) pendingBookingsExpired++;

    const confirmed = await this.bookingModel.find({
      'legs.flightId': flight._id,
      status: FlightBookingStatus.CONFIRMED,
    } as QueryFilter<FlightBooking>);
    let confirmedBookingsCancelled = 0;
    for (const b of confirmed) {
      // the airline cancelled, so the refund is always 100%
      const res = await this.cancelConfirmed(b, CancelledBy.AIRLINE, 100, new Date());
      if (res.changed) confirmedBookingsCancelled++;
    }
    return { holdsReleased, pendingBookingsExpired, confirmedBookingsCancelled };
  }

  // FLT-05: keep the booking copies in step and tell confirmed passengers. The id names the
  // flight and its revision, so each leg of a round trip and each change is its own notification.
  async onScheduleChanged(flight: FlightDocument, _previous: PreviousSchedule): Promise<void> {
    await this.bookingModel.updateMany(
      {
        'legs.flightId': flight._id,
        status: { $in: [FlightBookingStatus.PENDING_PAYMENT, FlightBookingStatus.CONFIRMED] },
      },
      { $set: { 'legs.$[l].departureUtc': flight.departureUtc, 'legs.$[l].arrivalUtc': flight.arrivalUtc } },
      { arrayFilters: [{ 'l.flightId': flight._id }] },
    );
    const confirmed = await this.bookingModel
      .find({ 'legs.flightId': flight._id, status: FlightBookingStatus.CONFIRMED } as QueryFilter<FlightBooking>, { _id: 1 })
      .lean();
    for (const { _id } of confirmed) {
      const action = this.action(_id, 'schedule-change-notification', `:${flight._id}:${flight.scheduleRevision}`);
      await this.bookingModel.updateOne(
        { _id, 'actions.id': { $ne: action.id } },
        { $push: { actions: action } },
      );
    }
  }

  // ----------------------------------------------------------- mapping

  static policyView(l: BookingLeg) {
    return {
      baggageVersion: l.policy.baggageVersion,
      cancellationVersion: l.policy.cancellationVersion,
      cancellationTiers: l.policy.cancellationTiers.map((t) => ({
        daysBeforeDeparture: t.daysBeforeDeparture,
        refundPercent: t.refundPercent,
      })),
      freeBags: l.policy.freeBags,
      maxBagKg: l.policy.maxBagKg,
      extraBagPriceMinor: l.policy.extraBagPriceMinor,
      maxExtraBags: l.policy.maxExtraBags,
    };
  }

  static toResponse(b: FlightBookingDocument): FlightBookingResponseDto {
    const snap = (a: BookingLeg['origin']) => ({
      airportId: String(a.airportId),
      iataCode: a.iataCode,
      name: a.name,
      city: a.city,
      timezone: a.timezone,
    });
    const refundAction = b.actions.findLast((a) => a.kind === 'refund-request');
    return {
      id: String(b._id),
      bookingReference: b.bookingReference,
      status: b.status,
      tripType: b.legs.length === 2 ? 'round_trip' : 'one_way',
      legs: b.legs.map((l) => ({
        flightId: String(l.flightId),
        airlineName: l.airlineName,
        airlineCode: l.airlineCode,
        flightNumber: l.flightNumber,
        cabinClass: l.cabinClass,
        seats: l.seats,
        origin: snap(l.origin),
        destination: snap(l.destination),
        departureUtc: l.departureUtc,
        arrivalUtc: l.arrivalUtc,
        departureLocal: formatLocalIso(l.departureUtc, l.origin.timezone),
        arrivalLocal: formatLocalIso(l.arrivalUtc, l.destination.timezone),
        fareMinor: l.fareMinor,
        baggageMinor: l.baggageMinor,
        policy: FlightBookingsService.policyView(l),
      })),
      passengers: b.passengers.map((p) => ({
        id: String(p._id),
        type: p.type,
        fullName: p.fullName,
        dateOfBirth: p.dateOfBirth,
        documentNumber: p.documentNumber,
      })),
      baggage: b.baggage.map((x) => ({
        passengerIndex: x.passengerIndex,
        legIndex: x.legIndex,
        extraBags: x.extraBags,
        priceMinor: x.priceMinor,
      })),
      fareTotalMinor: b.fareTotalMinor,
      baggageTotalMinor: b.baggageTotalMinor,
      totalPriceMinor: b.totalPriceMinor,
      currency: b.currency,
      paymentDeadline: b.paymentDeadline,
      acceptedPolicy: {
        acceptedAt: b.acceptedPolicy.acceptedAt,
        baggageVersions: b.acceptedPolicy.baggageVersions,
        cancellationVersions: b.acceptedPolicy.cancellationVersions,
      },
      confirmedAt: b.confirmedAt,
      cancellation: b.cancellation
        ? {
            cancelledAt: b.cancellation.cancelledAt,
            cancelledBy: b.cancellation.cancelledBy,
            refundPercent: b.cancellation.refundPercent,
            refundAmountMinor: b.cancellation.refundAmountMinor,
          }
        : undefined,
      refund: refundAction ? { deliveryStatus: refundAction.status } : undefined,
      createdAt: b.createdAt!,
    };
  }

  // ----------------------------------------------------------- helpers

  // FLT-12: round trips are refunded with the outbound flight's tiers.
  private refundPercentOf(b: FlightBookingDocument, now: Date): number {
    return refundPercentFor(b.legs[0].policy.cancellationTiers, b.legs[0].departureUtc, now);
  }

  private assertNotDeparted(b: FlightBookingDocument, verb: 'cancelled' | 'changed'): void {
    if (b.legs[0].departureUtc.getTime() <= Date.now()) {
      throw new ConflictException(`A booking cannot be ${verb} after departure`);
    }
  }

  // confirmed -> cancelled in one step: status, refund amount, the work for
  // Payments and the seats. A repeat finds it already cancelled and does nothing.
  private async cancelConfirmed(
    booking: FlightBookingDocument,
    by: CancelledBy,
    percent: number,
    now: Date,
  ): Promise<{ booking: FlightBookingDocument; changed: boolean }> {
    const refundAmountMinor = refundAmountFor(booking.totalPriceMinor, percent);
    const actions: BookingAction[] = [this.action(booking._id, 'cancellation-notification')];
    if (refundAmountMinor > 0 && booking.paymentId) {
      actions.push(
        this.action(booking._id, 'refund-request', '', {
          paymentId: booking.paymentId,
          amountMinor: refundAmountMinor,
          currency: booking.currency,
        }),
      );
    }
    const updated = await this.connection.transaction(async (session) => {
      const doc = await this.bookingModel.findOneAndUpdate(
        { _id: booking._id, status: FlightBookingStatus.CONFIRMED },
        {
          $set: {
            status: FlightBookingStatus.CANCELLED,
            cancellation: { cancelledAt: now, cancelledBy: by, refundPercent: percent, refundAmountMinor },
          },
          $push: { actions: { $each: actions } },
        },
        { returnDocument: 'after', session },
      );
      if (doc) {
        await this.releaseSeats(doc.legs, 'booked', session);
        await this.seats.releaseForBooking(doc._id, session);
      }
      return doc;
    });
    if (updated) return { booking: updated, changed: true };
    return { booking: (await this.bookingModel.findById(booking._id))!, changed: false };
  }

  // The booking's copy of a flight leg: flight data, airline policy and the fare, fixed at this moment.
  // The airline need not be active: a hold taken earlier still converts after a deactivation.
  private async buildLeg(flight: FlightDocument, cabinClass: CabinClass, seats: number, fareMinor: number): Promise<BookingLeg> {
    const airline = await this.airlines.findById(flight.airlineId);
    const cabin = flight.cabins.find((c) => c.cabinClass === cabinClass);
    const airports = await this.airports.findByIds([
      String(flight.originAirportId),
      String(flight.destinationAirportId),
    ]);
    const o = airports.get(String(flight.originAirportId));
    const d = airports.get(String(flight.destinationAirportId));
    if (!cabin || !o || !d) throw new NotFoundException('Flight data is incomplete');
    return {
      flightId: flight._id,
      airlineId: airline._id,
      airlineName: airline.name,
      airlineCode: airline.code,
      flightNumber: flight.flightNumber,
      cabinClass,
      seats,
      origin: { airportId: o._id, iataCode: o.iataCode, name: o.name, city: o.city, timezone: o.timezone },
      destination: { airportId: d._id, iataCode: d.iataCode, name: d.name, city: d.city, timezone: d.timezone },
      departureUtc: flight.departureUtc,
      arrivalUtc: flight.arrivalUtc,
      fareMinor,
      baggageMinor: 0,
      policy: {
        baggageVersion: airline.baggagePolicy.version,
        cancellationVersion: airline.cancellationPolicy.version,
        cancellationTiers: airline.cancellationPolicy.tiers.map((t) => ({
          daysBeforeDeparture: t.daysBeforeDeparture,
          refundPercent: t.refundPercent,
        })),
        freeBags: cabin.freeBags,
        maxBagKg: cabin.maxBagKg,
        extraBagPriceMinor: airline.baggagePolicy.extraBagPriceMinor,
        maxExtraBags: airline.baggagePolicy.maxExtraBags,
      },
    };
  }

  private action(
    bookingId: Types.ObjectId | string,
    kind: FlightActionKind,
    idSuffix = '',
    extra: Partial<BookingAction> = {},
  ): BookingAction {
    return { id: `flight:${bookingId}:${kind}${idSuffix}`, kind, status: 'pending', attempts: 0, ...extra };
  }

  private async releaseSeats(legs: BookingLeg[], from: 'held' | 'booked', session: ClientSession) {
    for (const leg of legs) {
      if (from === 'held') await this.inventory.releaseHeld(leg.flightId, leg.cabinClass, leg.seats, session);
      else await this.inventory.releaseBooked(leg.flightId, leg.cabinClass, leg.seats, session);
    }
  }

  private async confirmSeats(legs: BookingLeg[], session: ClientSession) {
    for (const leg of legs) {
      await this.inventory.confirmHeld(leg.flightId, leg.cabinClass, leg.seats, session);
    }
  }

  private async bookingOfConvertedHold(hold: { status: FlightHoldStatus; bookingId?: Types.ObjectId }) {
    if (hold.status !== FlightHoldStatus.CONVERTED || !hold.bookingId) return null;
    return this.bookingModel.findById(hold.bookingId);
  }

  // The type comes from the date of birth on the first departure date.
  private checkPassengers(input: PassengerInputDto[], counts: PassengerCounts, firstDeparture: Date) {
    const typed = input.map((p, i) => {
      if (p.dateOfBirth.getTime() > Date.now()) {
        throw new BadRequestException(`passengers[${i}].dateOfBirth is in the future`);
      }
      return { ...p, type: passengerTypeFor(ageOn(p.dateOfBirth, firstDeparture)) };
    });
    const count = (t: string) => typed.filter((p) => p.type === t).length;
    if (count('adult') !== counts.adults || count('child') !== counts.children || count('infant') !== counts.infants) {
      throw new BadRequestException(
        `Passengers must match the hold by date of birth: ${counts.adults} adult(s) 12+, ` +
          `${counts.children} child(ren) 2-11, ${counts.infants} infant(s) under 2`,
      );
    }
    return typed;
  }

  // FLT-08, FLT-19: extra bags are priced per airline policy and added to the total.
  private priceBaggage(
    input: ExtraBaggageInputDto[],
    passengers: { type: string }[],
    legs: BookingLeg[],
  ): ExtraBaggage[] {
    const seen = new Set<string>();
    const out: ExtraBaggage[] = [];
    input.forEach((b, i) => {
      if (b.extraBags === 0) return;
      const key = `${b.passengerIndex}:${b.legIndex}`;
      if (seen.has(key)) throw new BadRequestException(`baggage[${i}] repeats passenger ${b.passengerIndex} on leg ${b.legIndex}`);
      seen.add(key);
      const passenger = passengers[b.passengerIndex];
      const leg = legs[b.legIndex];
      if (!passenger) throw new BadRequestException(`baggage[${i}].passengerIndex does not exist`);
      if (!leg) throw new BadRequestException(`baggage[${i}].legIndex does not exist`);
      if (passenger.type === 'infant') throw new BadRequestException(`baggage[${i}]: infants have no baggage allowance`);
      if (b.extraBags > leg.policy.maxExtraBags) {
        throw new BadRequestException(`baggage[${i}]: at most ${leg.policy.maxExtraBags} extra bag(s) on ${leg.flightNumber}`);
      }
      const priceMinor = b.extraBags * leg.policy.extraBagPriceMinor;
      leg.baggageMinor += priceMinor;
      out.push({ passengerIndex: b.passengerIndex, legIndex: b.legIndex, extraBags: b.extraBags, priceMinor });
    });
    return out;
  }

  private async page(filter: Record<string, unknown>, page: number, limit: number) {
    const f = filter as QueryFilter<FlightBooking>;
    const [docs, total] = await Promise.all([
      this.bookingModel.find(f).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      this.bookingModel.countDocuments(f),
    ]);
    return { items: docs.map((d) => FlightBookingsService.toResponse(d)), meta: pageMeta(page, limit, total) };
  }

  static reference(): string {
    let ref = '';
    for (let i = 0; i < 6; i++) ref += REF_CHARS[randomInt(REF_CHARS.length)];
    return ref;
  }
}

// Passenger names come from users, so a cell that starts with = + - or @ gets
// a quote in front. Otherwise a spreadsheet could run it as a formula.
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
