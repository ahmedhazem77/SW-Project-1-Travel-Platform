import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { CabinClass, Flight, FlightStatus } from './schemas/flight.schema';

type Id = string | Types.ObjectId;

// Every seat change is one conditional update on the flight document, so two
// requests can never take the same seat. Callers pass their transaction
// session so a seat change and its booking change succeed or fail together.
@Injectable()
export class FlightInventoryService {
  constructor(@InjectModel(Flight.name) private readonly flightModel: Model<Flight>) {}

  // available -> held (FLT-22)
  async hold(flightId: Id, cabin: CabinClass, qty: number, session?: ClientSession) {
    const res = await this.flightModel.updateOne(
      {
        _id: flightId,
        status: FlightStatus.SCHEDULED,
        departureUtc: { $gt: new Date() },
        cabins: { $elemMatch: { cabinClass: cabin, availableSeats: { $gte: qty } } },
      },
      { $inc: { 'cabins.$.availableSeats': -qty, 'cabins.$.heldSeats': qty } },
      { session },
    );
    return res.modifiedCount === 1;
  }

  // held -> available (hold or unpaid booking ended)
  releaseHeld(flightId: Id, cabin: CabinClass, qty: number, session?: ClientSession) {
    return this.move(flightId, cabin, qty, 'heldSeats', 'availableSeats', session);
  }

  // held -> booked (payment verified)
  confirmHeld(flightId: Id, cabin: CabinClass, qty: number, session?: ClientSession) {
    return this.move(flightId, cabin, qty, 'heldSeats', 'bookedSeats', session);
  }

  // booked -> available (confirmed booking cancelled)
  releaseBooked(flightId: Id, cabin: CabinClass, qty: number, session?: ClientSession) {
    return this.move(flightId, cabin, qty, 'bookedSeats', 'availableSeats', session);
  }

  private async move(
    flightId: Id,
    cabin: CabinClass,
    qty: number,
    from: 'heldSeats' | 'bookedSeats',
    to: 'availableSeats' | 'bookedSeats',
    session?: ClientSession,
  ) {
    const res = await this.flightModel.updateOne(
      { _id: flightId, cabins: { $elemMatch: { cabinClass: cabin, [from]: { $gte: qty } } } },
      { $inc: { [`cabins.$.${from}`]: -qty, [`cabins.$.${to}`]: qty } },
      { session },
    );
    return res.modifiedCount === 1;
  }
}
