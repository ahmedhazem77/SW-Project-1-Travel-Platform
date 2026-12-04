import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model } from 'mongoose';
import { Types } from 'mongoose';
import type { FlightActor } from '../flights/flight-dependencies';
import { FlightsService } from '../flights/flights.service';
import { CabinClass, FlightStatus } from '../flights/schemas/flight.schema';
import { BookingSeatsResponseDto, ChooseSeatDto, SeatMapResponseDto } from './dto/seat.dto';
import { FlightBooking, FlightBookingStatus } from './schemas/flight-booking.schema';
import { FlightSeat } from './schemas/flight-seat.schema';
import { isValidSeat, seatMap } from './seat-map';

const DUPLICATE_KEY = 11000;

// FLT-28. If a moderator later shrinks a cabin, seats already taken outside the
// new map stay taken (still unique) and are released on cancel/expiry like any
// other; only new choices are validated against the current map.
// A seat is taken by inserting into flightSeats, where a unique index
// on {flightId, cabinClass, seat} decides races. No read-then-write.
@Injectable()
export class SeatSelectionService implements OnModuleInit {
  constructor(
    @InjectModel(FlightBooking.name) private readonly bookingModel: Model<FlightBooking>,
    @InjectModel(FlightSeat.name) private readonly seatModel: Model<FlightSeat>,
    @InjectConnection() private readonly connection: Connection,
    private readonly flights: FlightsService,
  ) {}

  async onModuleInit(): Promise<void> {
    // build the unique indexes before serving, so a clash stops startup
    await this.seatModel.init();
  }

  async seatMap(flightId: string, cabin: CabinClass): Promise<SeatMapResponseDto> {
    const flight = await this.flights.findById(flightId);
    const found = flight.cabins.find((c) => c.cabinClass === cabin);
    if (!found) throw new BadRequestException(`This flight has no ${cabin} cabin`);
    const takenSeats = new Set(
      (await this.seatModel.find({ flightId: flight._id, cabinClass: cabin }, { seat: 1 }).lean()).map((s) => s.seat),
    );
    return {
      flightId: String(flight._id),
      cabin,
      seats: seatMap(found.totalSeats).map((seat) => ({ seat, taken: takenSeats.has(seat) })),
    };
  }

  // Owner only, booking pending_payment (not yet past its deadline) or confirmed.
  // Choosing again for the same passenger and leg moves them: one upsert, so
  // the old seat is freed only if the new one was won.
  async choose(bookingId: string, dto: ChooseSeatDto, actor: FlightActor): Promise<BookingSeatsResponseDto> {
    const booking = await this.owned(bookingId, actor);
    const legIndex = dto.legIndex ?? 0;
    const leg = booking.legs[legIndex];
    if (!leg) throw new BadRequestException('No such leg');
    if (leg.departureUtc.getTime() <= Date.now()) throw new ConflictException('This flight has already departed');
    const passenger = booking.passengers[dto.passengerIndex];
    if (!passenger) throw new BadRequestException('No such passenger');
    if (passenger.type === 'infant') throw new BadRequestException('Infants take no seat');
    const flight = await this.flights.findById(leg.flightId);
    if (flight.status !== FlightStatus.SCHEDULED) throw new ConflictException('This flight is not open for seat selection');
    const cabin = flight.cabins.find((c) => c.cabinClass === leg.cabinClass);
    if (!cabin || !isValidSeat(cabin.totalSeats, dto.seat)) {
      throw new BadRequestException(`${dto.seat} is not a seat in the ${leg.cabinClass} cabin`);
    }

    try {
      await this.connection.transaction(async (session) => {
        // Touching the booking row in the same transaction makes a concurrent
        // expiry/cancel conflict with this write instead of leaving an orphan seat.
        const stillOpen = await this.bookingModel.updateOne(
          {
            _id: booking._id,
            $or: [
              { status: FlightBookingStatus.CONFIRMED },
              { status: FlightBookingStatus.PENDING_PAYMENT, paymentDeadline: { $gt: new Date() } },
            ],
          },
          { $currentDate: { updatedAt: true } },
          { session },
        );
        if (stillOpen.matchedCount === 0) {
          throw new ConflictException('Seats can only be chosen while the booking is held or confirmed');
        }
        await this.seatModel.updateOne(
          { bookingId: booking._id, passengerIndex: dto.passengerIndex, legIndex },
          {
            $set: { flightId: leg.flightId, cabinClass: leg.cabinClass, seat: dto.seat },
          },
          { upsert: true, session },
        );
      });
    } catch (err) {
      if ((err as { code?: number }).code === DUPLICATE_KEY) {
        throw new ConflictException(`Seat ${dto.seat} is already taken`);
      }
      throw err;
    }
    return this.forBooking(booking._id);
  }

  async forOwner(bookingId: string, actor: FlightActor): Promise<BookingSeatsResponseDto> {
    return this.forBooking((await this.owned(bookingId, actor))._id);
  }

  private async owned(bookingId: string, actor: FlightActor) {
    const booking = await this.bookingModel.findById(bookingId);
    if (!booking) throw new NotFoundException('Booking not found');
    if (!booking.userId.equals(actor.userId)) throw new ForbiddenException('Not your booking');
    return booking;
  }

  async forBooking(bookingId: Types.ObjectId | string): Promise<BookingSeatsResponseDto> {
    const rows = await this.seatModel.find({ bookingId }).sort({ legIndex: 1, passengerIndex: 1 }).lean();
    return {
      bookingId: String(bookingId),
      seats: rows.map((r) => ({ passengerIndex: r.passengerIndex, legIndex: r.legIndex, seat: r.seat })),
    };
  }

  // Called wherever a booking stops holding inventory: expiry, cancel, flight
  // cancel, and (FLT-27) a change of flight. Safe to call twice.
  async releaseForBooking(bookingId: Types.ObjectId | string, session?: ClientSession): Promise<number> {
    const res = await this.seatModel.deleteMany({ bookingId }, { session });
    return res.deletedCount;
  }
}
