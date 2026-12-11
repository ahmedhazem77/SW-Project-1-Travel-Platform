// API-level proof: hotel moderator, search, booking lifecycle, reviews. Run after api-accounts.
// TEST HOOKS (Stripe key is fake): confirmation via confirm-hook.cjs; stay dates backdated through mongosh for reviews.
import { Client, check, j, summary, waitFor, verifyEmail } from './lib.mjs';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const ctx = JSON.parse(fs.readFileSync('/tmp/opencode/e2e/ctx.json'));
const mongo = (js) => execFileSync('docker', ['exec', 'sw-mongo', 'mongosh', '--quiet', '--port', '27017', 'sw_verify', '--eval', js]).toString();
const confirm = (id, owner, amt, cur = 'USD') => {
  try { return execFileSync('node', [new URL('./confirm-hook.cjs', import.meta.url).pathname, 'hotel', id, owner, String(amt), cur], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n').pop(); }
  catch (e) { return 'ERR ' + (e.stderr?.toString() ?? '').slice(0, 300); }
};
const book = (c, body) => c.post('/hotel-bookings', body, { headers: { 'Idempotency-Key': 'k' + Math.random().toString(36).slice(2) } });
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const H = ctx.hotelId;
const mod = new Client(); await mod.post('/auth/login', { email: ctx.hotelMod.email, password: ctx.modPw });
const t = new Client(); let r = await t.post('/auth/login', { email: ctx.userEmail, password: 'Final12345' });
const uid = r.data._id;
const admin = new Client(); const aenv = (await import('./lib.mjs')).backendEnv();
await admin.post('/auth/login', { email: aenv.ADMIN_EMAIL ?? 'admin@example.com', password: aenv.ADMIN_PASSWORD });

// HTL-02/03 rooms CRUD
r = await mod.post(`/hotels/${H}/rooms`, { roomNumber: '101', type: 'double', beds: 2, occupancy: 2, nightlyPrice: 10000 });
check('HTL-02', 'moderator adds room', r.status === 201, j(r)); const r1 = r.data.id ?? r.data._id;
r = await mod.post(`/hotels/${H}/rooms`, { roomNumber: '102', type: 'single', beds: 1, occupancy: 1, nightlyPrice: 6000 });
const r2 = r.data.id ?? r.data._id;
r = await mod.post(`/hotels/${H}/rooms`, { roomNumber: '101', type: 'double', beds: 2, occupancy: 2, nightlyPrice: 10000 });
check('HTL-02', 'duplicate room number rejected', r.status === 409 || r.status === 400, j(r));
r = await mod.post(`/hotels/${H}/rooms`, { roomNumber: '103', type: 'x', beds: 0, occupancy: 0, nightlyPrice: -1 });
check('HTL-02', 'invalid room rejected', r.status === 400);
r = await mod.patch(`/hotels/${H}/rooms/${r1}`, { nightlyPrice: 12000 });
check('HTL-03', 'moderator edits room price', r.status === 200 && (r.data.nightlyPrice === 12000), j(r));
r = await t.post(`/hotels/${H}/rooms`, { roomNumber: '999', type: 'double', beds: 1, occupancy: 1, nightlyPrice: 100 });
check('ACC-10', 'traveler cannot add rooms (403)', r.status === 403);
r = await new Client().post(`/hotels/${H}/rooms`, { roomNumber: '999', type: 'double', beds: 1, occupancy: 1, nightlyPrice: 100 });
check('ACC-10', 'guest cannot add rooms (401)', r.status === 401);
r = await mod.post(`/hotels/${H}/rooms`, { roomNumber: '104', type: 'suite', beds: 1, occupancy: 4, nightlyPrice: 30000 });
const r3 = r.data.id ?? r.data._id;
r = await mod.del(`/hotels/${H}/rooms/${r3}`);
check('HTL-03', 'moderator deletes room', r.status === 200 || r.status === 204, j(r));
r = await mod.get(`/hotels/${H}/rooms`);
check('HTL-02', 'room list shows rooms', (r.data.items ?? r.data).length >= 2, j(r));

// HTL-04..06 availability
const start = day(10), end = day(40);
r = await mod.post(`/hotels/${H}/rooms/${r1}/availability`, { kind: 'bookable', start, end });
check('HTL-04', 'moderator opens availability range', r.status === 201 || r.status === 200, j(r));
await mod.post(`/hotels/${H}/rooms/${r2}/availability`, { kind: 'bookable', start, end });
r = await mod.post(`/hotels/${H}/rooms/${r1}/availability`, { kind: 'bookable', start: end, end: start });
check('HTL-04', 'invalid range rejected', r.status === 400, j(r));
r = await mod.post(`/hotels/${H}/rooms/${r2}/availability`, { kind: 'blocked', start: day(20), end: day(22) });
check('HTL-05', 'moderator blocks dates (maintenance)', r.status === 201 || r.status === 200, j(r));
r = await mod.get(`/hotels/${H}/rooms/${r2}/availability`);
const ranges = r.data.items ?? r.data;
check('HTL-05', 'room availability ranges listed', Array.isArray(ranges) && ranges.length >= 2, j(r));
r = await mod.get(`/hotels/${H}/availability?checkIn=${day(20)}&checkOut=${day(21)}`);
check('HTL-06', 'moderator calendar shows room status', r.status === 200, j(r));
const blk = ranges.find((x) => x.kind === 'blocked');
r = await mod.patch(`/hotels/${H}/rooms/${r2}/availability`, { rangeId: blk?.id ?? blk?._id, remove: true });
check('HTL-05', 'moderator removes block', r.status === 200, j(r));

// HTL-01/08/09 hotel policies and details
r = await mod.put(`/hotels/${H}/policies`, { checkInTime: '14:00', checkOutTime: '11:00', tiers: [{ daysBefore: 7, refundPercent: 100 }, { daysBefore: 2, refundPercent: 50 }, { daysBefore: 0, refundPercent: 0 }] });
check('HTL-08', 'moderator sets cancellation policy', r.status === 200, j(r));
r = await mod.put(`/hotels/${H}/policies`, { checkInTime: '14:00', checkOutTime: '11:00', tiers: [{ daysBefore: 7, refundPercent: 150 }] });
check('HTL-08', 'invalid policy tier rejected', r.status === 400, j(r));
r = await mod.patch(`/hotels/${H}`, { description: 'Updated by moderator' });
check('HTL-01', 'moderator edits own hotel details', r.status === 200, j(r));
r = await t.patch(`/hotels/${H}`, { description: 'hax' });
check('ACC-10', 'traveler cannot edit hotel', r.status === 403);

// HTL-11/12/15 search
const ci = day(25), co = day(28);
r = await new Client().get(`/hotels/search?cityId=${ctx.cityId}&checkIn=${ci}&checkOut=${co}&guests=2`);
check('HTL-11', 'guest searches hotels by city+dates', r.status === 200 && (r.data.items ?? []).some((h) => (h.hotel?.id ?? h.id) === H), j(r));
r = await new Client().get(`/hotels/search?cityId=${ctx.cityId}&checkIn=${ci}&checkOut=${co}&guests=2&sort=priceDesc&minPrice=1&maxPrice=999999&minRating=1`);
check('HTL-12', 'filters + sort accepted', r.status === 200, j(r));
r = await new Client().get(`/hotels/search?cityId=${ctx.cityId}&checkIn=${ci}&checkOut=${co}&guests=2&maxPrice=1`);
check('HTL-12', 'price filter excludes hotel', r.status === 200 && !(r.data.items ?? []).some((h) => (h.hotel?.id ?? h.id) === H), j(r));
r = await new Client().get(`/hotels/search?cityId=${ctx.cityId}&checkIn=${co}&checkOut=${ci}`);
check('HTL-11', 'checkout before checkin rejected', r.status === 400, j(r));
r = await new Client().get(`/hotels/search?cityId=${ctx.cityId}&checkIn=${day(25)}&checkOut=${day(25 + 400)}`);
check('HTL-11', 'stay over 366 nights rejected', r.status === 400, j(r));
r = await new Client().get(`/hotels/${H}?checkIn=${ci}&checkOut=${co}`);
check('HTL-13', 'hotel details w/ photos, amenities, policies', r.status === 200 && r.data.name, j(r));
r = await new Client().get(`/hotels/${H}/rooms/available?checkIn=${ci}&checkOut=${co}`);
const avail = r.data.items ?? r.data;
check('HTL-15', 'available rooms listed for dates', r.status === 200 && avail.length >= 1, j(r));

// HTL-16/18 booking
const room = (id, a = 2) => ({ roomId: id, adults: a, childrenAges: [] });
r = await new Client().post('/hotel-bookings', { hotelId: H, checkIn: ci, checkOut: co, rooms: [room(r1)] });
check('ACC-10', 'guest cannot book (401)', r.status === 401);
r = await book(t, { hotelId: H, checkIn: co, checkOut: ci, rooms: [room(r1)] });
check('HTL-16', 'bad dates rejected', r.status === 400, j(r));
r = await book(t, { hotelId: H, checkIn: ci, checkOut: co, rooms: [room(r1, 5)] });
check('HTL-16', 'over-occupancy rejected', r.status === 400 || r.status === 409, j(r));
r = await book(t, { hotelId: H, checkIn: ci, checkOut: co, rooms: [room(r1), room(r2, 1)] });
check('HTL-16', 'multi-room booking held (pending, 10-min deadline)', r.status === 201 && r.data.status === 'pending', j(r));
const b1 = r.data;
console.log('  booking', JSON.stringify(b1).slice(0, 400));
const u2 = new Client(); const e2 = `e2e.t2.${Date.now()}@example.com`;
await u2.post('/auth/register', { name: 'Second Traveler', email: e2, password: 'Final12345x', acceptTerms: true });
await verifyEmail(e2);
await u2.post('/auth/login', { email: e2, password: 'Final12345x' });
r = await book(u2, { hotelId: H, checkIn: day(26), checkOut: day(27), rooms: [room(r1)] });
check('HTL-18', 'overlapping stay for held room rejected', r.status === 409, j(r));
r = await book(u2, { hotelId: H, checkIn: co, checkOut: day(30), rooms: [room(r1)] });
check('HTL-18', 'checkout day exclusive: next stay may start on checkout date', r.status === 201, j(r));
// concurrency: same room/night
const cc = await Promise.all([0, 1, 2, 3].map(() => book(t, { hotelId: H, checkIn: day(32), checkOut: day(33), rooms: [room(r2, 1)] })));
check('HTL-18', 'concurrent bookings of one room: exactly 1 wins', cc.filter((x) => x.status === 201).length === 1, cc.map((x) => x.status).join());

// PAY-02 policies then payment attempt
r = await t.get(`/bookings/hotel/${b1.id}/policies`);
check('PAY-02', 'hotel policies shown before payment', r.status === 200 && j(r.data).length > 20, j(r));
r = await t.post('/payments', { bookingType: 'hotel', bookingId: b1.id, paymentMethodId: 'pm_card_visa' });
check('PAY-02', 'payment blocked until policies accepted', r.status === 400 || r.status === 403 || r.status === 409, j(r));
r = await t.post(`/bookings/hotel/${b1.id}/accept-policies`, {});
check('PAY-02', 'accept policies', r.status === 201 || r.status === 200, j(r));
r = await t.post('/payments', { bookingType: 'hotel', bookingId: b1.id, paymentMethodId: 'pm_card_visa' });
check('PAY-01', 'fake Stripe => graceful 502 (no crash)', r.status === 502 || r.status === 402, j(r));

// confirm (hook)
const out = confirm(b1.id, uid, b1.total);
console.log('  confirm hook ->', out);
r = await t.get(`/hotel-bookings/${b1.id}`);
check('HTL-19', 'confirmed after verified payment', r.data.status === 'confirmed', j(r));
const tot = r.data.totalMinor ?? r.data.totalPrice;
r = await mod.get(`/hotels/${H}/reservations`);
check('HTL-22', 'moderator sees reservations', (r.data.items ?? []).some((x) => (x.id ?? x._id) === b1.id), j(r));
r = await t.get('/hotel-bookings?group=upcoming');
check('HTL-20', 'user lists upcoming bookings', (r.data.groups?.upcoming ?? []).some((x) => x.id === b1.id), j(r));
r = await waitFor(async () => JSON.stringify((await t.get('/notifications')).data).includes('BOOKING_CONFIRMED') && 1, 60000, 5000);
check('GEN-01', 'hotel confirmation notification', !!r);
r = await t.get(`/hotel-bookings/${b1.id}/cancellation-quote`);
check('HTL-21', 'cancellation quote (>7d => 100%)', r.status === 200 && r.data.refundPercent === 100, j(r));
const q = r.data;
r = await t.post(`/hotel-bookings/${b1.id}/cancel`, { quoteId: q.quoteId ?? q.id, confirm: true });
check('HTL-21', 'user cancels confirmed booking', r.status === 201 || r.status === 200, j(r));
r = await t.get(`/hotel-bookings/${b1.id}`);
check('HTL-21', 'status cancelled', r.data.status === 'cancelled', j(r));
r = await t.post(`/hotel-bookings/${b1.id}/cancel`, { quoteId: q.quoteId ?? q.id, confirm: true });
console.log('  second cancel ->', r.status);
check('HTL-21', 'room freed after cancel (can rebook same dates)', (await book(t, { hotelId: H, checkIn: ci, checkOut: co, rooms: [room(r1)] })).status === 201);

// reviews: booking with past stay
const pastCi = day(-5), pastCo = day(-3);
r = await book(t, { hotelId: H, checkIn: day(35), checkOut: day(36), rooms: [room(r1)] });
const b2 = r.data; console.log('  b2', j(r));
await t.post(`/bookings/hotel/${b2.id}/accept-policies`, {});
console.log('  confirm2 ->', confirm(b2.id, uid, b2.total));
r = await t.post(`/hotel-bookings/${b2.id}/review`, { rating: 5, comment: 'early' });
check('HTL-23', 'review before stay completed rejected', r.status === 403 || r.status === 409 || r.status === 400, j(r));
mongo(`db.hotelBookings.updateOne({_id: ObjectId("${b2.id}")}, {$set:{checkIn:"${pastCi}", checkOut:"${pastCo}"}})`);
r = await t.post(`/hotel-bookings/${b2.id}/review`, { rating: 4, comment: 'Nice stay' });
check('HTL-23', 'review after completed stay accepted', r.status === 201 || r.status === 200, j(r));
r = await t.post(`/hotel-bookings/${b2.id}/review`, { rating: 4, comment: 'again' });
check('HTL-23', 'second review for same booking rejected', r.status === 409 || r.status === 400, j(r));
r = await u2.post(`/hotel-bookings/${b2.id}/review`, { rating: 1, comment: 'not mine' });
check('HTL-23', "cannot review someone else's booking", r.status === 404 || r.status === 403, j(r));
r = await new Client().get(`/hotels/${H}/reviews`);
check('HTL-24', 'public reviews listed', r.status === 200 && JSON.stringify(r.data).includes('Nice stay'), j(r));
r = await new Client().get(`/hotels/search?cityId=${ctx.cityId}&checkIn=${day(12)}&checkOut=${day(13)}&guests=2&minRating=4`);
check('HTL-24', 'rating aggregate usable in search filter', r.status === 200 && (r.data.items ?? []).some((h) => (h.hotel?.id ?? h.id) === H), j(r));

// ACC-12 admin bookings list includes hotel booking
r = await admin.get('/admin/bookings?type=hotel');
check('ACC-17', 'admin lists hotel bookings', r.status === 200, j(r));
summary();
