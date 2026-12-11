import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { FlightsService } from '../flights/flights.service';
import { FlightActionsService } from './flight-actions.service';
import { FlightBookingsService } from './flight-bookings.service';
import { FlightChangesService } from './flight-changes.service';
import { FlightHoldsService } from './flight-holds.service';

const EVERY_MS = 30_000;

// Background work for flights, every 30 seconds: give back seats of expired
// holds and unpaid bookings (a TTL index alone would not do that), mark
// flights as departed and retry pending actions.
@Injectable()
export class FlightWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(FlightWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly holds: FlightHoldsService,
    private readonly bookings: FlightBookingsService,
    private readonly changes: FlightChangesService,
    private readonly flights: FlightsService,
    private readonly actions: FlightActionsService,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return; // tests call run() themselves
    this.timer = setInterval(() => void this.run(), EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async run(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const holds = await this.holds.expireDueHolds(now);
      const bookings = await this.bookings.expireDueBookings(now);
      await this.changes.expireDue(now);
      await this.flights.markDeparted(now);
      await this.bookings.completeDueBookings(now);
      await this.actions.deliverPending();
      if (holds || bookings) this.logger.log(`Expired ${holds} hold(s) and ${bookings} unpaid booking(s)`);
    } catch (err) {
      this.logger.error('Flight worker run failed', err as Error);
    } finally {
      this.running = false;
    }
  }
}
