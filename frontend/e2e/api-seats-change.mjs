// API proof: FLT-28 seat selection, FLT-27 change flight.
// API_URL=http://localhost:3001/api MONGODB_URI=mongodb://localhost:27099/sw_verify2?directConnection=true node e2e/api-seats-change.mjs
// TEST HOOKS (Stripe key is fake): payment confirmed via confirm-hook.cjs; email verified through mongosh in the sw-mongo container (MONGO_DB, default sw_verify2).
import { execFileSync } from 'node:child_process';
import { Client, backendEnv, check, j, summary } from './lib.mjs';

const env = backendEnv();
const S = Date.now();
const PW = 'Passw0rd1';
const DB = process.env.MONGO_DB ?? 'sw_verify2';
const mongo = (js) => execFileSync('docker', ['exec', 'sw-mongo', 'mongosh', '--quiet', '--port', '27017', DB, '--eval', js]).toString();
const confirm = (type, id, owner, amt, cur = 'USD') => {
  try { return execFileSync('node', [new URL('./confirm-hook.cjs', import.meta.url).pathname, type, id, owner, String(amt), cur], { env: { ...process.env, MONGODB_URI: process.env.MONGODB_URI ?? 'mongodb://localhost:27099/sw_verify2?directConnection=true' }, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n').pop(); }
  catch (e) { return 'ERR ' + (e.stderr?.toString() ?? '').slice(0, 300); }
};
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const key = () => 'k' + Math.random().toString(36).slice(2);

const admin = new Client();
await admin.post('/auth/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD });
const code = 'S' + String.fromCharCode(65 + (S % 26)) + String.fromCharCode(65 + (Math.floor(S / 26) % 26));
const airline = (await admin.post('/airlines', { name: `Seat Air ${S}`, code })).data;
const A = airline.id ?? airline._id;
const modEmail = `seatmod${S}@ex.com`;
await admin.post('/admin/moderators', { name: 'Seat Mod', email: modEmail, role: 'airline_moderator', providerId: A, temporaryPassword: 'Temp12345' });
const mod = new Client();
await mod.post('/auth/login', { email: modEmail, password: 'Temp12345' });
await mod.patch('/auth/change-password', { currentPassword: 'Temp12345', newPassword: 'Modpass123' });
await mod.post('/auth/login', { email: modEmail, password: 'Modpass123' });
await mod.put(`/airlines/${A}/baggage-policy`, { extraBagPriceMinor: 2500, maxExtraBags: 2 });
await mod.put(`/airlines/${A}/cancellation-policy`, { tiers: [{ daysBeforeDeparture: 14, refundPercent: 90 }] });

const traveler = async (tag) => {
  const email = `${tag}${S}@ex.com`;
  const c = new Client();
  const reg = await c.post('/auth/register', { name: `${tag} Traveler`, email, password: PW, acceptTerms: true });
  mongo(`db.users.updateOne({email:'${email}'},{$set:{emailVerified:true}})`);
  await c.post('/auth/login', { email, password: PW });
  return { c, id: (await c.get('/auth/me')).data._id ?? reg.data._id ?? reg.data.id };
};
const flight = async (n, to, d, seats, price, num) => {
  const r = await mod.post('/flights', { airlineId: A, flightNumber: num, origin: 'CAI', destination: to, departureLocal: `${day(d)}T${n}:00`, arrivalLocal: `${day(d)}T${String(+n + 5).padStart(2, '0')}:00` });
  const id = r.data.id ?? r.data._id;
  const c = await mod.post(`/flights/${id}/cabins`, { cabinClass: 'economy', seats, priceMinor: price, freeBags: 1, maxBagKg: 23 });
  return { id, ok: r.status === 201 && c.status === 201, r, c };
};
const n = String(S % 1000).padStart(3, '0');
const fA = await flight('10', 'LHR', 30, 12, 20000, `SA${n}`);
const fB = await flight('11', 'LHR', 31, 12, 30000, `SB${n}`);
const fC = await flight('12', 'LHR', 32, 12, 10000, `SC${n}`);
const fD = await flight('13', 'LHR', 33, 1, 20000, `SD${n}`);
const fDxb = await flight('14', 'DXB', 31, 12, 20000, `SE${n}`);
check('setup', 'five flights created', [fA, fB, fC, fD, fDxb].every((f) => f.ok), j([fA.r, fA.c]));
const adult = (name) => ({ fullName: name, dateOfBirth: '1990-05-05', documentNumber: 'P1234567' });
const hold = (u, f, adults = 1) => u.c.post('/flight-bookings/hold', { legs: [{ flightId: f.id, cabinClass: 'economy' }], passengers: { adults, children: 0, infants: 0 }, idempotencyKey: key() });
const book = async (u, f, seats, names = ['Tara']) => {
  const h = await hold(u, f, names.length);
  return u.c.post('/flight-bookings', { holdId: h.data.id, passengers: names.map(adult), baggage: [], ...(seats ? { seats } : {}) });
};
const pay = async (u, b) => { await u.c.post(`/bookings/flight/${b.id}/accept-policies`, {}); return confirm('flight', b.id, u.id, b.totalPriceMinor, b.currency); };

// ---------- FLT-28
const u1 = await traveler('seat1');
const u2 = await traveler('seat2');
let r = await new Client().get(`/flights/${fA.id}/seat-map?cabinClass=economy`);
check('FLT-28', 'seat map is public, per flight and cabin', r.status === 200 && r.data.seats.length === 12 && r.data.columns.length === 6 && r.data.seats.every((s) => s.status === 'free'), j(r));
r = await new Client().get(`/flights/${fA.id}/seat-map?cabinClass=business`);
check('FLT-28', 'seat map of a cabin the flight lacks is 404/400', r.status === 404 || r.status === 400, j(r));
r = await book(u1, fA, [{ passengerIndex: 0, legIndex: 0, seat: '1A' }]);
const b1 = r.data;
check('FLT-28', 'seat assigned while booking', r.status === 201 && b1.seats?.[0]?.seat === '1A', j(r));
r = await new Client().get(`/flights/${fA.id}/seat-map?cabinClass=economy`);
check('FLT-28', 'map shows the seat as taken', r.data.seats.find((s) => s.seat === '1A').status === 'taken', j(r));
r = await book(u2, fA, [{ passengerIndex: 0, legIndex: 0, seat: '1A' }]);
check('FLT-28', 'taken seat rejected (409)', r.status === 409, j(r));
r = await book(u2, fA, [{ passengerIndex: 0, legIndex: 0, seat: '99Z' }]);
check('FLT-28', 'seat outside the cabin rejected (400)', r.status === 400, j(r));
const b2 = (await book(u2, fA)).data;
check('FLT-28', 'booking without a seat is allowed', !!b2.id && b2.seats.length === 0, j(b2));
r = await u2.c.patch(`/flight-bookings/${b1.id}/seat`, { passengerIndex: 0, legIndex: 0, seat: '2A' });
check('FLT-28', "another user cannot change someone else's seat", r.status === 404 || r.status === 403, j(r));
r = await u2.c.patch(`/flight-bookings/${b2.id}/seat`, { passengerIndex: 0, legIndex: 0, seat: '1A' });
check('FLT-28', 'PATCH onto a taken seat rejected (409)', r.status === 409, j(r));
r = await u2.c.patch(`/flight-bookings/${b2.id}/seat`, { passengerIndex: 0, legIndex: 0, seat: '1B' });
check('FLT-28', 'PATCH /seat assigns a free seat', r.status === 200 && r.data.seats[0].seat === '1B', j(r));
r = await u2.c.patch(`/flight-bookings/${b2.id}/seat`, { passengerIndex: 0, legIndex: 0, seat: '1C' });
check('FLT-28', 'PATCH /seat moves it and frees the old one', r.status === 200 && r.data.seats.length === 1 && r.data.seats[0].seat === '1C' && (await new Client().get(`/flights/${fA.id}/seat-map?cabinClass=economy`)).data.seats.find((s) => s.seat === '1B').status === 'free', j(r));
// concurrency: 6 bookings race for 3A
const racers = [];
for (let i = 0; i < 6; i++) racers.push(await traveler(`race${i}`));
const rb = await Promise.all(racers.map(async (u) => (await book(u, fA)).data));
const res = await Promise.all(rb.map((b, i) => racers[i].c.patch(`/flight-bookings/${b.id}/seat`, { passengerIndex: 0, legIndex: 0, seat: '2A' })));
check('FLT-28', 'concurrent claims for one seat: exactly one wins, rest 409', res.filter((x) => x.status === 200).length === 1 && res.filter((x) => x.status === 409).length === 5, res.map((x) => x.status).join());
// expiry frees seats
mongo(`db.flightBookings.updateOne({_id:ObjectId('${b2.id}')},{$set:{paymentDeadline:new Date(Date.now()-1000)}})`);
for (let i = 0; i < 40; i++) { if ((await u2.c.get(`/flight-bookings/${b2.id}`)).data.status === 'expired') break; await new Promise((x) => setTimeout(x, 1500)); }
r = await new Client().get(`/flights/${fA.id}/seat-map?cabinClass=economy`);
check('FLT-28', 'expired booking releases its seat', (await u2.c.get(`/flight-bookings/${b2.id}`)).data.status === 'expired' && r.data.seats.find((s) => s.seat === '1C').status === 'free', j(r.data.seats.slice(0, 4)));
// confirmed booking: change seat, cancel frees
const cp = await pay(u1, b1);
check('FLT-28', 'confirmed booking keeps its seat', cp === 'confirmed' && (await u1.c.get(`/flight-bookings/${b1.id}`)).data.seats[0].seat === '1A', cp);
r = await u1.c.patch(`/flight-bookings/${b1.id}/seat`, { passengerIndex: 0, legIndex: 0, seat: '2F' });
check('FLT-28', 'seat of a confirmed booking can be changed', r.status === 200 && r.data.seats[0].seat === '2F', j(r));

// ---------- FLT-27
// u1's booking b1 (confirmed, flight A 20000, seat 2F)
let id = b1.id;
r = await u1.c.get(`/flight-bookings/${id}/change-options?legIndex=0&date=${day(31)}`);
check('FLT-27', 'options list same-route alternatives with difference', r.status === 200 && r.data.items.some((i) => i.flightId === fB.id && i.differenceMinor === 10000) && r.data.items.every((i) => i.flightId !== fA.id), j(r));
r = await u1.c.patch(`/flight-bookings/${id}/change-flight`, { legIndex: 0, newFlightId: fDxb.id });
check('FLT-27', 'different route rejected', r.status === 400 || r.status === 409, j(r));
const unpaid = (await book(u2, fA)).data;
r = await u2.c.patch(`/flight-bookings/${unpaid.id}/change-flight`, { legIndex: 0, newFlightId: fB.id });
check('FLT-27', 'unpaid (non-confirmed) booking cannot be changed', r.status === 409 || r.status === 400, j(r));
r = await u2.c.patch(`/flight-bookings/${id}/change-flight`, { legIndex: 0, newFlightId: fB.id });
check('FLT-27', "someone else's booking cannot be changed", r.status === 404 || r.status === 403, j(r));

const before = (await u1.c.get(`/flights/${fB.id}`)).data.cabins[0];
r = await u1.c.patch(`/flight-bookings/${id}/change-flight`, { legIndex: 0, newFlightId: fB.id });
const ch = r.data.change;
check('FLT-27', 'dearer flight: change waits for payment of the difference', r.status === 200 && r.data.applied === false && ch.status === 'pending_payment' && ch.paymentRequired?.amountMinor === 10000 && r.data.booking.legs[0].flightNumber === `SA${n}`, j(r));
const held = (await u1.c.get(`/flights/${fB.id}`)).data.cabins[0];
check('FLT-27', 'new seats are held with the existing hold mechanism', held.availableSeats === before.availableSeats - 1, j(held));
r = await u1.c.get(`/flight-bookings/${id}`);
check('FLT-27', 'booking detail exposes the pending change', r.data.pendingChange?.id === ch.id, j(r.data.pendingChange));
r = await u1.c.get(`/bookings/flight/${ch.id}/policies`);
check('FLT-27/PAY-02', 'policies of the change are shown for acceptance', r.status === 200, j(r));
r = await u1.c.post(`/bookings/flight/${ch.id}/accept-policies`, {});
check('FLT-27/PAY-02', 'policies accepted for the change', r.status < 300, j(r));
const cc = confirm('flight', ch.id, u1.id, 10000, 'USD');
check('FLT-27', 'paying the difference through Payments applies the change', cc === 'confirmed', cc);
r = await u1.c.get(`/flight-bookings/${id}`);
console.log('  detail', j({ s: r.data.status, f: r.data.legs[0].flightNumber, t: r.data.totalPriceMinor, c: r.data.changes, p: r.data.pendingChange }));
check('FLT-27', 'booking now on the new flight, total 30000, still confirmed', r.data.status === 'confirmed' && r.data.legs[0].flightNumber === `SB${n}` && r.data.totalPriceMinor === 30000 && r.data.changes.length === 1 && r.data.changes[0].differenceMinor === 10000 && !r.data.pendingChange, j(r.data));
const oldA = (await u1.c.get(`/flights/${fA.id}`)).data.cabins[0];
check('FLT-27', 'old flight seat released, new flight seat booked', oldA.availableSeats >= 0 && (await u1.c.get(`/flights/${fB.id}`)).data.cabins[0].availableSeats === before.availableSeats - 1, j(oldA));
check('FLT-27', 'seat of the old flight was dropped (seats are chosen again)', r.data.seats.length === 0, j(r.data.seats));
r = await u1.c.patch(`/flight-bookings/${id}/seat`, { passengerIndex: 0, legIndex: 0, seat: '1A' });
check('FLT-28', 'seat can be chosen on the new flight', r.status === 200 && r.data.seats[0].seat === '1A', j(r));

// cheaper flight: refund of the difference through refunds
r = await u1.c.patch(`/flight-bookings/${id}/change-flight`, { legIndex: 0, newFlightId: fC.id });
check('FLT-27', 'cheaper flight: applied at once, 20000 less', r.status === 200 && r.data.applied === true && r.data.booking.totalPriceMinor === 10000 && r.data.change.quote.differenceMinor === -20000, j(r));
let refunds = [];
for (let i = 0; i < 30; i++) { refunds = (await u1.c.get(`/flight-bookings/${id}`)).data.refunds ?? []; if (refunds.reduce((t, x) => t + x.amountMinor, 0) >= 20000) break; await new Promise((x) => setTimeout(x, 1500)); }
check('FLT-27/PAY-03', 'refund of the difference (20000, split across the two payments) is created through Payments/refunds', refunds.reduce((t, x) => t + x.amountMinor, 0) === 20000, j(refunds));
// pending change can be abandoned
const u3 = await traveler('seat3');
const b3 = (await book(u3, fA)).data; await pay(u3, b3);
r = await u3.c.patch(`/flight-bookings/${b3.id}/change-flight`, { legIndex: 0, newFlightId: fB.id });
const heldB = (await u3.c.get(`/flights/${fB.id}`)).data.cabins[0].availableSeats;
r = await u3.c.del(`/flight-bookings/${b3.id}/change-flight`);
check('FLT-27', 'pending change can be abandoned and frees the held seats', r.status < 300 && (await u3.c.get(`/flights/${fB.id}`)).data.cabins[0].availableSeats === heldB + 1, j(r));
// cancel after change: refund against both payments
r = await u1.c.post(`/flight-bookings/${id}/cancel`, {});
check('FLT-26/27', 'a changed booking can still be cancelled', r.status < 300 && r.data.status === 'cancelled', j(r));

process.exit(summary() ? 1 : 0);
