/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS test bootstrap requires dynamic module loading. */
// Test hook: boots Nest context (compiled dist) and confirms a pending booking as if Stripe verified the payment.
const ROOT = process.env.BE_ROOT ?? '/home/sico/Code/SW-M2/backend';
process.chdir(ROOT);
require(ROOT + '/node_modules/dotenv').config({ path: ROOT + '/.env' });
const R = ROOT + '/dist/';
const { NestFactory } = require(ROOT + '/node_modules/@nestjs/core');
const { Types } = require(ROOT + '/node_modules/mongoose');
const { AppModule } = require(R + 'app.module');
const { FlightBookingGateway } = require(R + 'payments/gateways/flight-booking.gateway');
const { BookingLifecycleService } = require(R + 'hotel-bookings/booking-lifecycle.service');
(async () => {
  const [type, id, owner, amount, cur] = process.argv.slice(2);
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  // Stand-in for what Stripe+Payments would have stored for a verified payment.
  const { getConnectionToken } = require(ROOT + '/node_modules/@nestjs/mongoose');
  const conn = app.get(getConnectionToken());
  const pid = new Types.ObjectId();
  const filter = { bookingType: type, bookingId: new Types.ObjectId(id) };
  await conn.collection('payments').updateOne(filter, { $set: { userId: new Types.ObjectId(owner), amountMinor: +amount, currency: cur, status: 'SUCCEEDED', stripePaymentIntentId: 'pi_e2e_' + pid, failureMessage: null, bookingSettled: true, updatedAt: new Date() }, $setOnInsert: { _id: pid, attempts: 1, refundedMinor: 0, settleAttempts: 0, createdAt: new Date() } }, { upsert: true });
  const stored = await conn.collection('payments').findOne(filter); const payId = String(stored._id);
  const out = type === 'flight'
    ? { disposition: await app.get(FlightBookingGateway).confirmPayment({ bookingId: id, userId: owner, paymentId: payId, amountMinor: +amount, currency: cur }) }
    : await app.get(BookingLifecycleService).confirmPayment({ bookingId: new Types.ObjectId(id), ownerId: new Types.ObjectId(owner), paymentId: payId, amount: +amount, currency: cur });
  console.log(out.disposition);
  await app.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
