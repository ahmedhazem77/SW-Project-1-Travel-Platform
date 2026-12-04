import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { FlightHoldsService } from '../flight-bookings/flight-holds.service';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import { PaymentsController } from '../payments/payments.controller';
import { VerifiedUserGuard } from './guards/verified-user.guard';

// ACC-02: the check runs before any dependency is touched, so none are needed.
describe('unverified users cannot create bookings or payments (ACC-02)', () => {
  const userId = new Types.ObjectId();
  const flightActor = {
    userId,
    role: 'traveler' as const,
    emailVerified: false,
  };
  const denied = new ForbiddenException('Email not verified');

  it('flight hold', async () => {
    const svc = Object.create(FlightHoldsService.prototype);
    await expect(svc.createHold({}, flightActor)).rejects.toThrow(denied);
  });

  it('flight booking', async () => {
    const svc = Object.create(FlightBookingsService.prototype);
    await expect(svc.createBooking({}, flightActor)).rejects.toThrow(denied);
  });

  it('hotel booking', async () => {
    const svc = Object.create(HotelBookingsService.prototype);
    await expect(svc.create(flightActor, {}, 'key')).rejects.toThrow(denied);
  });

  it('payment creation is guarded by VerifiedUserGuard', () => {
    const guards: unknown[] = Reflect.getMetadata(
      '__guards__',
      PaymentsController.prototype.create,
    );
    expect(guards).toContain(VerifiedUserGuard);
  });
});
