import type { FlightDocument } from './schemas/flight.schema';

export interface PreviousSchedule {
  departureUtc: Date;
  arrivalUtc: Date;
}

// The bookings module listens to these, so flights doesn't import it (that
// would be a circular module). Handlers must be safe to run twice.
export interface FlightEventsListener {
  onFlightCancelled(flight: FlightDocument): Promise<Record<string, number>>;
  onScheduleChanged(flight: FlightDocument, previous: PreviousSchedule): Promise<void>;
}
