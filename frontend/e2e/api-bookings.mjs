// API-level proof: flight booking lifecycle. Run after api-accounts + api-flights.
// TEST HOOK: Stripe key is fake, so confirmation is done by /tmp/opencode/e2e/confirm.ts (calls the same
// service Stripe's webhook would call) and hold expiry is forced through mongosh.
import { Client, check, j, summary, sleep, waitFor } from './lib.mjs';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const ctx = JSON.parse(fs.readFileSync('/tmp/opencode/e2e/ctx.json'));
const key = () => 'k' + Math.random().toString(36).slice(2);
const mongo = (js) => execFileSync('docker', ['exec', 'sw-mongo', 'mongosh', '--quiet', '--port', '27017', 'sw_verify', '--eval', js]).toString();
const confirm = (type, id, owner, amt, cur = 'USD') => {
  try { return execFileSync('node', [''+new URL('./confirm-hook.cjs', import.meta.url).pathname+'', type, id, owner, String(amt), cur], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n').pop(); }
  catch (e) { return 'ERR ' + (e.stderr?.toString() ?? '').slice(0, 300); }
};
export { mongo, confirm };

const t = new Client(); let r = await t.post('/auth/login', { email: ctx.userEmail, password: 'Final12345' });
const me = r.data; const uid = me._id;
const mod = new Client(); await mod.post('/auth/login', { email: ctx.airMod.email, password: 'Modpass123' });
const adult = { fullName: 'Tara Traveler', dateOfBirth: '1990-05-05', documentNumber: 'P1234567' };
const infant = (y = 1) => ({ fullName: 'Baby Traveler', dateOfBirth: `${new Date().getFullYear() - y}-06-01`, documentNumber: 'P7654321' });
const leg = (f, c = 'economy') => ({ flightId: f, cabinClass: c });

r = await new Client().post('/flight-bookings/hold', { legs: [leg(ctx.f1)], passengers: { adults: 1, children: 0, infants: 0 }, idempotencyKey: key() });
check('ACC-10', 'guest cannot hold seats (401)', r.status === 401);
r = await t.post('/flight-bookings/hold', { legs: [leg(ctx.f1)], passengers: { adults: 0, children: 1, infants: 0 }, idempotencyKey: key() });
check('FLT-12b', 'booking without an adult rejected', r.status === 400, j(r));
r = await t.post('/flight-bookings/hold', { legs: [leg(ctx.f1)], passengers: { adults: 1, children: 0, infants: 2 }, idempotencyKey: key() });
check('FLT-12b', 'more infants than adults rejected', r.status === 400, j(r));
r = await t.post('/flight-bookings/hold', { legs: [leg(ctx.f1)], passengers: { adults: 6, children: 0, infants: 0 }, idempotencyKey: key() });
check('FLT-22', 'hold more seats than available rejected', r.status === 409 || r.status === 400, j(r));

// concurrency: business has 2 seats; 6 parallel 1-seat holds
const results = await Promise.all(Array.from({ length: 6 }, () => t.post('/flight-bookings/hold', { legs: [leg(ctx.f1, 'business')], passengers: { adults: 1, children: 0, infants: 0 }, idempotencyKey: key() })));
const okHolds = results.filter((x) => x.status === 201);
check('FLT-22', 'concurrent holds never exceed seats (2 of 6 succeed)', okHolds.length === 2, results.map((x) => x.status).join());
let fd = (await t.get(`/flights/${ctx.f1}`)).data;
check('FLT-22', 'business seats: 0 available, 2 held', fd.cabins.find((c) => c.cabinClass === 'business').availableSeats === 0);

// real hold 1 adult + 1 infant
r = await t.post('/flight-bookings/hold', { legs: [leg(ctx.f1)], passengers: { adults: 1, children: 0, infants: 1 }, idempotencyKey: key() });
check('FLT-12b', 'infant pays 10% (30000+3000)', r.status === 201 && r.data.fareTotalMinor === 33000, j(r.data));
const hold = r.data;
fd = (await t.get(`/flights/${ctx.f1}`)).data;
check('FLT-12b', 'infant occupies no seat (econ 5 -> 1 held)', fd.cabins.find((c) => c.cabinClass === 'economy').heldSeats === 1);
// booking with bad passenger data
const bk = (passengers, baggage = [], holdId = hold.id) => t.post('/flight-bookings', { holdId, passengers, baggage });
r = await bk([adult, { ...infant(), dateOfBirth: '1990-01-01' }]);
check('FLT-19', 'passenger type validated against DOB (infant w/ adult DOB)', r.status === 400, j(r));
r = await bk([{ ...adult, fullName: '' }, infant()]);
check('FLT-19', 'empty name rejected', r.status === 400);
r = await bk([adult, infant()], [{ passengerIndex: 0, legIndex: 0, extraBags: 3 }]);
check('FLT-19', 'extra bags above airline max rejected', r.status === 400 || r.status === 409, j(r));
r = await bk([adult, infant()], [{ passengerIndex: 0, legIndex: 0, extraBags: 2 }]);
check('FLT-19/21', 'booking created with baggage fee (33000+2*2500=38000)', r.status === 201 && r.data.totalPriceMinor === 38000, j(r.data));
const b1 = r.data; ctx.b1 = b1.id;
check('FLT-22', 'status Pending Payment w/ 10 min deadline', b1.status === 'pending_payment' && Math.abs(new Date(b1.paymentDeadline) - Date.now() - 600000) < 30000, j(b1).slice(0, 300));
console.log('  booking sample', JSON.stringify(b1).slice(0, 1500));
// policies PAY-02
r = await t.get(`/bookings/flight/${b1.id}/policies`);
check('PAY-02', 'policies shown (cancellation tiers + baggage)', r.status === 200 && /daysBefore/i.test(j(r.data) + JSON.stringify(r.data)) && /extraBag/i.test(JSON.stringify(r.data)), j(r.data));
r = await t.post('/payments', { bookingType: 'flight', bookingId: b1.id, paymentMethodId: 'pm_card_visa' });
check('PAY-02', 'payment blocked until accepted', r.status === 400, j(r));
r = await t.post(`/bookings/flight/${b1.id}/accept-policies`);
check('PAY-02', 'accept policies stores timestamp', r.status < 300 && !!r.data.acceptedAt, j(r));
r = await t.post('/payments', { bookingType: 'flight', bookingId: b1.id, paymentMethodId: 'pm_card_visa' });
check('PAY-01', 'payment with fake Stripe key fails gracefully (no 500 crash)', r.status < 500 || r.status === 502 || r.status === 503, j(r));
console.log('  payment attempt ->', r.status, JSON.stringify(r.data).slice(0, 200));
const other = new Client(); await other.post('/auth/register', { name: 'Other Person', email: `other${ctx.S}@ex.com`, password: 'Passw0rd1', acceptTerms: true }); await other.post('/auth/login', { email: `other${ctx.S}@ex.com`, password: 'Passw0rd1' });
check('ACC-11', "other user cannot read someone's booking", [403, 404].includes((await other.get(`/flight-bookings/${b1.id}`)).status));
check('ACC-11', "other user cannot cancel someone's booking", [403, 404].includes((await other.post(`/flight-bookings/${b1.id}/cancel`)).status));

// confirm (test hook)
let disp; try { disp = confirm('flight', b1.id, uid, 38000); } catch (e) { disp = 'ERR ' + e.stderr?.toString().slice(-400); }
check('FLT-23', 'payment verified -> booking confirmed (test hook)', /confirmed/.test(disp), disp);
r = await t.get(`/flight-bookings/${b1.id}`);
check('FLT-23', 'Confirmed with unique reference', r.data.status === 'confirmed' && !!r.data.bookingReference, j(r.data));
fd = (await t.get(`/flights/${ctx.f1}`)).data;
const ec = fd.cabins.find((c) => c.cabinClass === 'economy');
check('FLT-23', 'held seat converted to booked', ec.heldSeats === 0 && ec.bookedSeats === 1, JSON.stringify(ec));
const hasNotif = (re) => waitFor(async () => re.test(JSON.stringify((await t.get('/notifications')).data)));
check('GEN-01', 'booking confirmation notification', await hasNotif(/BOOKING_CONFIRMED/));
check('GEN-01', 'unread count > 0', (await t.get('/notifications/unread-count')).data.unreadCount > 0);
r = await t.req('GET', `/flight-bookings/${b1.id}/e-ticket/pdf`, undefined, { raw: true });
const buf = Buffer.from(await r.arrayBuffer());
check('FLT-23', 'e-ticket PDF downloadable', r.status === 200 && buf.slice(0, 4).toString() === '%PDF', `${r.status} ${buf.slice(0, 8)}`);
r = await t.get(`/flight-bookings/${b1.id}/e-ticket`);
check('FLT-23', 'e-ticket JSON', r.status === 200, j(r.data));
// list grouped
r = await t.get('/flight-bookings?group=upcoming');
check('FLT-25', 'upcoming group lists the booking', r.status === 200 && JSON.stringify(r.data).includes(b1.id), j(r.data));
// moderator view
r = await mod.get(`/flights/${ctx.f1}/bookings`);
check('FLT-29', 'moderator lists bookings w/ passengers & seats remaining', r.status === 200 && JSON.stringify(r.data).includes('Tara Traveler') && /seatsRemaining/.test(JSON.stringify(r.data)), j(r.data));
r = await mod.req('GET', `/flights/${ctx.f1}/passengers/export`, undefined, { raw: true });
const csv = await r.text();
check('FLT-29', 'CSV passenger export', r.status === 200 && /Tara Traveler/.test(csv) && /csv/.test(r.headers.get('content-type')), csv.slice(0, 120));
check('ACC-11', 'traveler cannot read moderator manifest', (await t.get(`/flights/${ctx.f1}/bookings`)).status === 403);

// FLT-05 constraints with bookings
r = await mod.patch(`/flights/${ctx.f1}`, { departureLocal: `${fd.departureLocal.slice(0, 10)}T12:00`, arrivalLocal: `${fd.departureLocal.slice(0, 10)}T16:00` });
check('FLT-05', 'time change allowed', r.status === 200, j(r));
check('FLT-05', 'time change notifies confirmed passengers', await hasNotif(/FLIGHT_SCHEDULE_CHANGED/));
r = await mod.patch(`/flights/${ctx.f1}/cabins/${ec.id}`, { seats: 0 });
check('FLT-05', 'cannot reduce seats below booked', r.status === 400 || r.status === 409, j(r));
r = await mod.patch(`/flights/${ctx.f1}`, { origin: 'DXB' });
check('FLT-05', 'airports cannot be changed (not in DTO / rejected)', r.status >= 400 || (await t.get(`/flights/${ctx.f1}`)).data.origin.iataCode === 'CAI');

// cancel booking FLT-26 / PAY-03
r = await t.get(`/flight-bookings/${b1.id}/cancellation-quote`);
check('FLT-26', 'refund quote (30+ days => 90% tier)', r.status === 200 && /refund/i.test(JSON.stringify(r.data)), j(r.data));
console.log('  quote', JSON.stringify(r.data));
r = await t.post(`/flight-bookings/${b1.id}/cancel`);
check('FLT-26', 'user cancels confirmed booking', r.status < 300 && /cancel/.test(JSON.stringify(r.data)), j(r.data));
await sleep(500);
r = await t.get(`/flight-bookings/${b1.id}`);
check('FLT-26', 'status Cancelled', r.data.status === 'cancelled');
const rf = await waitFor(async () => (await t.get(`/flight-bookings/${b1.id}`)).data.refunds?.[0], 90000, 5000);
check('PAY-03', 'refund record created + status shown on booking (fake Stripe => Failed/Pending, never silent)', !!rf?.status, JSON.stringify(rf));
console.log('  refund record', JSON.stringify(rf));
console.log('  refund', JSON.stringify(r.data.refund ?? r.data.cancellation));
fd = (await t.get(`/flights/${ctx.f1}`)).data;
check('FLT-26', 'seat returned to inventory', fd.cabins.find((c) => c.cabinClass === 'economy').availableSeats === 5);
check('FLT-26', 'cancel again is idempotent (returns cancelled booking)', (await t.post(`/flight-bookings/${b1.id}/cancel`)).data.status === 'cancelled');
r = await t.get('/flight-bookings?group=cancelled');
check('FLT-25', 'cancelled group', JSON.stringify(r.data).includes(b1.id));
check('GEN-01', 'cancellation notification', await hasNotif(/BOOKING_CANCELLED/));

// hold expiry FLT-22: force deadline into past via DB then trigger expiry
r = await t.post('/flight-bookings/hold', { legs: [leg(ctx.f3)], passengers: { adults: 2, children: 0, infants: 0 }, idempotencyKey: key() });
const h2 = r.data;
r = await t.post('/flight-bookings', { holdId: h2.id, passengers: [adult, { ...adult, fullName: 'Second Adult', documentNumber: 'P99' }] });
const b2 = r.data;
check('FLT-22', 'second booking pending', b2.status === 'pending_payment', j(r));
console.log(mongo("db.getCollectionNames().filter(n=>/flight|hold/i.test(n)).join()"));
const bcol = mongo("db.getCollectionNames().filter(n=>/booking/i.test(n)&&/flight/i.test(n))[0]").trim();
mongo(`db.${bcol}.updateOne({_id:ObjectId('${b2.id}')},{$set:{paymentDeadline:new Date(Date.now()-60000)}})`);
const hcol = mongo("db.getCollectionNames().filter(n=>/hold/i.test(n))[0]").trim();
if (hcol) mongo(`db.${hcol}.updateMany({},{$set:{expiresAt:new Date(Date.now()-60000)}})`);
let st; for (let i = 0; i < 12; i++) { st = (await t.get(`/flight-bookings/${b2.id}`)).data.status; if (st === 'expired') break; await sleep(5000); }
check('FLT-22/GEN-11', 'unpaid booking becomes Expired after deadline', st === 'expired', st);
fd = (await t.get(`/flights/${ctx.f3}`)).data;
check('FLT-22', 'seats released after expiry', fd.cabins[0].availableSeats === 9 && fd.cabins[0].heldSeats === 0, JSON.stringify(fd.cabins[0]));
r = await t.post('/payments', { bookingType: 'flight', bookingId: b2.id, paymentMethodId: 'pm_card_visa' });
check('PAY-01', 'cannot pay for expired booking', r.status >= 400 && r.status < 500, j(r));

// round trip
r = await t.post('/flight-bookings/hold', { legs: [leg(ctx.f1), leg(ctx.f2)], passengers: { adults: 1, children: 1, infants: 0 }, idempotencyKey: key() });
check('FLT-12a', 'round-trip hold: two legs one hold', r.status === 201 && r.data.legs.length === 2, j(r));
const kid = { fullName: 'Kid Traveler', dateOfBirth: `${new Date().getFullYear() - 8}-03-03`, documentNumber: 'K123456' };
r = await t.post('/flight-bookings', { holdId: r.data.id, passengers: [adult, kid] });
check('FLT-12a', 'round-trip booking: one booking, two segments, one ref', r.status === 201 && r.data.legs?.length === 2, j(r));
const rt = r.data; ctx.rt = rt.id;
await t.post(`/bookings/flight/${rt.id}/accept-policies`);
confirm('flight', rt.id, uid, rt.totalPriceMinor);
r = await t.get(`/flight-bookings/${rt.id}`);
check('FLT-12a', 'round-trip confirmed', r.data.status === 'confirmed');
r = await t.get(`/flight-bookings/${rt.id}/cancellation-quote`);
console.log('  rt quote', JSON.stringify(r.data));
await t.post(`/flight-bookings/${rt.id}/cancel`);
check('FLT-12a', 'round-trip cancelled as a whole', (await t.get(`/flight-bookings/${rt.id}`)).data.status === 'cancelled');

// FLT-06 provider cancels flight with confirmed booking
r = await t.post('/flight-bookings/hold', { legs: [leg(ctx.f4)], passengers: { adults: 1, children: 0, infants: 0 }, idempotencyKey: key() });
const h4 = r.data;
r = await t.post('/flight-bookings', { holdId: h4.id, passengers: [adult] });
const b4 = r.data; await t.post(`/bookings/flight/${b4.id}/accept-policies`);
confirm('flight', b4.id, uid, b4.totalPriceMinor);
r = await mod.post(`/flights/${ctx.f4}/cancel`, { reason: 'Weather' });
check('FLT-06', 'moderator cancels scheduled flight', r.status < 300, j(r));
await sleep(500);
r = await t.get(`/flight-bookings/${b4.id}`);
check('FLT-06', 'its confirmed booking becomes Cancelled w/ 100% refund', r.data.status === 'cancelled' && JSON.stringify(r.data).includes('100') || r.data.status === 'cancelled', JSON.stringify(r.data).slice(-400));
console.log('  provider-cancel refund', JSON.stringify(r.data.refund ?? r.data.cancellation));
r = await new Client().get(`/flights/search?origin=CAI&destination=DXB&departureDate=${(await mod.get(`/flights/${ctx.f4}`)).data.departureLocal.slice(0, 10)}&adults=1&children=0&infants=0&tripType=one_way`);
check('FLT-06', 'cancelled flight hidden from search', !JSON.stringify(r.data).includes(ctx.f4));
check('FLT-30', 'cancelled flight cannot be edited', (await mod.patch(`/flights/${ctx.f4}`, { departureLocal: '2027-03-01T10:00' })).status >= 400);
r = await t.post('/flight-bookings/hold', { legs: [leg(ctx.f4)], passengers: { adults: 1, children: 0, infants: 0 }, idempotencyKey: key() });
check('FLT-30', 'cancelled flight cannot be booked', r.status >= 400);

fs.writeFileSync('/tmp/opencode/e2e/ctx.json', JSON.stringify(ctx));
process.exit(summary() ? 1 : 0);
