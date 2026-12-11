import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model } from 'mongoose';
import { Types } from 'mongoose';
import { FlightsService } from '../flights/flights.service';
import { CabinClass } from '../flights/schemas/flight.schema';
import { isSeatInCabin, seatColumns, seatLabels } from '../flights/seat-map';
import type { SeatMapResponseDto, SeatRequestDto } from './dto/flight-seat.dto';
import { FlightBooking, FlightBookingDocument, FlightBookingStatus } from './schemas/flight-booking.schema';
import { FlightSeat } from './schemas/flight-seat.schema';

function isDuplicateKey(err: unknown): boolean {
  return (err as { code?: number } | null)?.code === 11000;
}

const SEATED = [FlightBookingStatus.PENDING_PAYMENT, FlightBookingStatus.CONFIRMED];

// FLT-28. The flightSeats unique index decides who gets a seat. The booking is
// rewritten in the same transaction, so a seat can neither be kept by a booking
// that was cancelled meanwhile nor be given to two bookings.
@Injectable()
export class FlightSeatsService {
  constructor(
    @InjectModel(FlightSeat.name) private readonly seatModel: Model<FlightSeat>,
    @InjectModel(FlightBooking.name) private readonly bookingModel: Model<FlightBooking>,
    @InjectConnection() private readonly connection: Connection,
    private readonly flights: FlightsService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.seatModel.init();
  }

  async seatMap(flightId: string, cabinClass: CabinClass): Promise<SeatMapResponseDto> {
    const flight = await this.flights.findById(flightId);
    const cabin = flight.cabins.find((c) => c.cabinClass === cabinClass);
    if (!cabin) throw new NotFoundException('This flight has no such cabin');
    const taken = new Set(
      (await this.seatModel.find({ flightId: flight._id, cabinClass }, { seat: 1 }).lean()).map((s) => s.seat),
    );
    return {
      flightId: String(flight._id),
      cabinClass,
      columns: seatColumns(cabinClass),
      seats: seatLabels(cabinClass, cabin.totalSeats).map((seat) => ({
        seat,
        status: taken.has(seat) ? 'taken' : 'free',
      })),
    };
  }

  // Inside the caller's transaction. Rejects a seat that does not exist, an
  // infant, or a passenger/leg that is not on the booking. Every request is
  // checked before any seat is taken.
  async assignAll(booking: FlightBookingDocument, requests: SeatRequestDto[], session: ClientSession): Promise<void> {
    const seen = new Set<string>();
    const seatOf = new Set<string>();
    for (const r of requests) {
      const leg = booking.legs[r.legIndex];
      const passenger = booking.passengers[r.passengerIndex];
      if (!leg) throw new BadRequestException(`legIndex ${r.legIndex} does not exist`);
      if (!passenger) throw new BadRequestException(`passengerIndex ${r.passengerIndex} does not exist`);
      if (passenger.type === 'infant') throw new BadRequestException('Infants travel on a lap and have no seat');
      const key = `${r.passengerIndex}:${r.legIndex}`;
      if (seen.has(key)) throw new BadRequestException(`Passenger ${r.passengerIndex} is given two seats on leg ${r.legIndex}`);
      seen.add(key);
      const seatKey = `${r.legIndex}:${r.seat}`;
      if (seatOf.has(seatKey)) throw new ConflictException(`Seat ${r.seat} is chosen twice`);
      seatOf.add(seatKey);
      const flight = await this.flights.findById(leg.flightId);
      const cabin = flight.cabins.find((c) => c.cabinClass === leg.cabinClass);
      if (!cabin || !isSeatInCabin(leg.cabinClass, cabin.totalSeats, r.seat)) {
        throw new BadRequestException(`Seat ${r.seat} does not exist in ${leg.cabinClass} on ${leg.flightNumber}`);
      }
    }
    for (const r of requests) await this.lock(booking, r.passengerIndex, r.legIndex, r.seat, session);
    await this.bookingModel.updateOne(
      { _id: booking._id },
      { $push: { seats: { $each: requests.map((r) => ({ passengerIndex: r.passengerIndex, legIndex: r.legIndex, seat: r.seat })) } } },
      { session },
    );
  }

  // PATCH /flight-bookings/:id/seat. seat = null gives the seat back.
  async setSeat(booking: FlightBookingDocument, req: { passengerIndex: number; legIndex: number; seat: string | null }) {
    const leg = booking.legs[req.legIndex];
    const passenger = booking.passengers[req.passengerIndex];
    if (!leg) throw new BadRequestException(`legIndex ${req.legIndex} does not exist`);
    if (!passenger) throw new BadRequestException(`passengerIndex ${req.passengerIndex} does not exist`);
    if (passenger.type === 'infant') throw new BadRequestException('Infants travel on a lap and have no seat');
    if (!SEATED.includes(booking.status)) throw new ConflictException(`A ${booking.status} booking has no seats to choose`);
    if (leg.departureUtc.getTime() <= Date.now()) throw new ConflictException('This flight has already departed');
    if (req.seat !== null) {
      const flight = await this.flights.findById(leg.flightId);
      const cabin = flight.cabins.find((c) => c.cabinClass === leg.cabinClass);
      if (!cabin || !isSeatInCabin(leg.cabinClass, cabin.totalSeats, req.seat)) {
        throw new BadRequestException(`Seat ${req.seat} does not exist in ${leg.cabinClass} on ${leg.flightNumber}`);
      }
    }
    return this.connection.transaction(async (session) => {
      // writing the booking first makes a parallel cancel or change conflict with this call
      const updated = await this.bookingModel.findOneAndUpdate(
        {
          _id: booking._id,
          status: { $in: SEATED },
          [`legs.${req.legIndex}.flightId`]: leg.flightId,
        },
        { $pull: { seats: { passengerIndex: req.passengerIndex, legIndex: req.legIndex } } },
        { returnDocument: 'after', session },
      );
      if (!updated) throw new ConflictException('The booking changed, reload it and choose again');
      await this.seatModel.deleteOne(
        { bookingId: booking._id, passengerIndex: req.passengerIndex, legIndex: req.legIndex },
        { session },
      );
      if (req.seat === null) return updated;
      await this.lock(updated, req.passengerIndex, req.legIndex, req.seat, session);
      return (await this.bookingModel.findOneAndUpdate(
        { _id: booking._id },
        { $push: { seats: { passengerIndex: req.passengerIndex, legIndex: req.legIndex, seat: req.seat } } },
        { returnDocument: 'after', session },
      ))!;
    });
  }

  // All seats of a booking, or of one leg, go back. Called in the transaction
  // that ends the booking or moves the leg; the booking's own seats array is
  // cleared by that same update.
  async releaseFor(bookingId: Types.ObjectId, session: ClientSession, legIndex?: number): Promise<void> {
    await this.seatModel.deleteMany(legIndex === undefined ? { bookingId } : { bookingId, legIndex }, { session });
  }

  private async lock(booking: FlightBookingDocument, passengerIndex: number, legIndex: number, seat: string, session: ClientSession) {
    const leg = booking.legs[legIndex];
    try {
      await this.seatModel.create(
        [{ flightId: leg.flightId, cabinClass: leg.cabinClass, seat, bookingId: booking._id, passengerIndex, legIndex }],
        { session },
      );
    } catch (err) {
      if (isDuplicateKey(err)) throw new ConflictException(`Seat ${seat} is already taken`);
      throw err;
    }
  }
}
