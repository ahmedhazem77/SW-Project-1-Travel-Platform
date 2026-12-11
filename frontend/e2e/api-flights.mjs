// API-level proof: airline moderator + flights + traveler flight booking. Needs ctx.json from api-accounts.mjs
import { Client, backendEnv, check, j, summary, sleep } from './lib.mjs';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const ctx = JSON.parse(fs.readFileSync('/tmp/opencode/e2e/ctx.json'));
const S = ctx.S;
const day = (n) => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };
const mod = new Client();
let r = await mod.post('/auth/login', { email: ctx.airMod.email, password: ctx.modPw });
check('ACC-04', 'airline moderator logs in', r.status === 200 && r.data.role === 'airline_moderator', j(r));
const A = ctx.airlineId;

r = await mod.patch(`/airlines/${A}`, { name: `E2E Air ${S} Renamed` });
check('FLT-01', 'moderator edits own airline', r.status === 200 && r.data.name.includes('Renamed'), j(r));
r = await mod.patch(`/airlines/${A}`, { code: 'a' });
check('FLT-01', 'invalid airline code rejected', r.status === 400, j(r));
const other = await new Client().post('/auth/login', { email: ctx.hotelMod.email, password: ctx.hotelMod.pw });
const hm = new Client(); await hm.post('/auth/login', { email: ctx.hotelMod.email, password: ctx.hotelMod.pw });
check('ACC-11', 'hotel moderator cannot edit airline', (await hm.patch(`/airlines/${A}`, { name: 'Hacked' })).status === 403);
r = await mod.put(`/airlines/${A}/baggage-policy`, { extraBagPriceMinor: 2500, maxExtraBags: 2 });
check('FLT-08', 'baggage policy set', r.status === 200, j(r));
r = await mod.put(`/airlines/${A}/baggage-policy`, { extraBagPriceMinor: 0, maxExtraBags: 2 });
check('FLT-08', 'extra bag price must be >0', r.status === 400, j(r));
r = await mod.put(`/airlines/${A}/cancellation-policy`, { tiers: [{ daysBeforeDeparture: 14, refundPercent: 90 }, { daysBeforeDeparture: 3, refundPercent: 50 }] });
check('FLT-09', 'cancellation tiers set', r.status === 200, j(r));
r = await mod.put(`/airlines/${A}/cancellation-policy`, { tiers: [{ daysBeforeDeparture: 3, refundPercent: 90 }, { daysBeforeDeparture: 3, refundPercent: 50 }] });
check('FLT-09', 'duplicate thresholds rejected', r.status === 400, j(r));
r = await mod.put(`/airlines/${A}/cancellation-policy`, { tiers: [{ daysBeforeDeparture: 3, refundPercent: 101 }] });
check('FLT-09', 'refund >100 rejected', r.status === 400);

const dep = day(30), ret = day(37);
const mkFlight = (o) => mod.post('/flights', { airlineId: A, ...o });
r = await mkFlight({ flightNumber: `E2${S % 10000}`, origin: 'CAI', destination: 'LHR', departureLocal: `${dep}T10:30`, arrivalLocal: `${dep}T14:45` });
check('FLT-03', 'create flight CAI->LHR (local times)', r.status === 201, j(r));
const f1 = r.data; ctx.f1 = f1.id ?? f1._id;
check('FLT-03/GEN-06', 'stored as UTC (CAI winter UTC+2 => 08:30Z)', /T08:30:00/.test(JSON.stringify(f1)), j(f1));
check('FLT-30', 'new flight is Scheduled', f1.status === 'scheduled', f1.status);
r = await mkFlight({ flightNumber: `E2${S % 10000}`, origin: 'CAI', destination: 'LHR', departureLocal: `${dep}T20:30`, arrivalLocal: `${dep}T23:45` });
check('FLT-03', 'duplicate flight number same date rejected', r.status === 409 || r.status === 400, j(r));
r = await mkFlight({ flightNumber: 'XX1', origin: 'CAI', destination: 'CAI', departureLocal: `${dep}T10:30`, arrivalLocal: `${dep}T14:45` });
check('FLT-03', 'identical airports rejected', r.status === 400, j(r));
r = await mkFlight({ flightNumber: 'XX2', origin: 'CAI', destination: 'LHR', departureLocal: `${dep}T10:30`, arrivalLocal: `${dep}T08:00` });
check('FLT-03', 'arrival before departure rejected', r.status === 400);
r = await mkFlight({ flightNumber: 'XX3', origin: 'CAI', destination: 'LHR', departureLocal: `${day(-2)}T10:30`, arrivalLocal: `${day(-2)}T14:45` });
check('FLT-03', 'departure in past rejected', r.status === 400);
r = await mkFlight({ flightNumber: 'XX4', origin: 'CAI', destination: 'ZZZ', departureLocal: `${dep}T10:30`, arrivalLocal: `${dep}T14:45` });
check('FLT-02', 'unknown airport rejected', r.status >= 400);
// arrival "before departure in local time but after in UTC": LHR 08:00 -> CAI 09:30 same day is valid
r = await mkFlight({ flightNumber: `E3${S % 10000}`, origin: 'LHR', destination: 'CAI', departureLocal: `${ret}T08:00`, arrivalLocal: `${ret}T13:30` });
check('FLT-03', 'create return flight LHR->CAI', r.status === 201, j(r));
ctx.f2 = r.data.id ?? r.data._id;

const cab = (fid, o) => mod.post(`/flights/${fid}/cabins`, o);
r = await cab(ctx.f1, { cabinClass: 'economy', seats: 5, priceMinor: 30000, freeBags: 1, maxBagKg: 23 });
check('FLT-04', 'add economy cabin', r.status === 201, j(r));
r = await cab(ctx.f1, { cabinClass: 'economy', seats: 5, priceMinor: 30000, freeBags: 1, maxBagKg: 23 });
check('FLT-04', 'duplicate cabin class rejected', r.status === 409 || r.status === 400, j(r));
check('FLT-04', 'zero seats rejected', (await cab(ctx.f1, { cabinClass: 'first', seats: 0, priceMinor: 1, freeBags: 1, maxBagKg: 1 })).status === 400);
check('FLT-04', 'price <=0 rejected', (await cab(ctx.f1, { cabinClass: 'first', seats: 2, priceMinor: 0, freeBags: 1, maxBagKg: 1 })).status === 400);
check('FLT-04', 'bad cabin name rejected', (await cab(ctx.f1, { cabinClass: 'luxury', seats: 2, priceMinor: 100, freeBags: 1, maxBagKg: 1 })).status === 400);
r = await cab(ctx.f1, { cabinClass: 'business', seats: 2, priceMinor: 90000, freeBags: 2, maxBagKg: 32 });
check('FLT-04', 'add business cabin', r.status === 201, j(r));
await cab(ctx.f2, { cabinClass: 'economy', seats: 5, priceMinor: 28000, freeBags: 1, maxBagKg: 23 });
await cab(ctx.f2, { cabinClass: 'business', seats: 2, priceMinor: 85000, freeBags: 2, maxBagKg: 32 });
// extra flights for sorting / filtering
r = await mkFlight({ flightNumber: `E4${S % 10000}`, origin: 'CAI', destination: 'LHR', departureLocal: `${dep}T06:00`, arrivalLocal: `${dep}T11:30` });
ctx.f3 = r.data.id ?? r.data._id; await cab(ctx.f3, { cabinClass: 'economy', seats: 9, priceMinor: 20000, freeBags: 0, maxBagKg: 20 });
// flight to cancel + flight for time-change
r = await mkFlight({ flightNumber: `E5${S % 10000}`, origin: 'CAI', destination: 'DXB', departureLocal: `${day(40)}T09:00`, arrivalLocal: `${day(40)}T13:00` });
ctx.f4 = r.data.id ?? r.data._id; await cab(ctx.f4, { cabinClass: 'economy', seats: 3, priceMinor: 15000, freeBags: 1, maxBagKg: 23 });

// FLT-05 edit
const fd = (await mod.get(`/flights/${ctx.f1}`)).data;
const econ = fd.cabins.find((c) => c.cabinClass === 'economy');
r = await mod.patch(`/flights/${ctx.f1}/cabins/${econ.id ?? econ._id}`, { priceMinor: 31000 });
check('FLT-05', 'edit cabin price', r.status === 200, j(r));
r = await mod.patch(`/flights/${ctx.f1}/cabins/${econ.id ?? econ._id}`, { priceMinor: 30000 });
r = await mod.patch(`/flights/${ctx.f1}`, { departureLocal: `${dep}T10:45`, arrivalLocal: `${dep}T15:00` });
check('FLT-05', 'edit flight times', r.status === 200, j(r));
await mod.patch(`/flights/${ctx.f1}`, { departureLocal: `${dep}T10:30`, arrivalLocal: `${dep}T14:45` });
check('ACC-11', 'other airline-less user cannot edit flight', (await hm.patch(`/flights/${ctx.f1}`, { departureLocal: `${dep}T11:30` })).status === 403);

// public detail / search (guest)
const g = new Client();
r = await g.get(`/flights/${ctx.f1}`);
check('FLT-17', 'guest sees details: airline, cabins, baggage, policy, local times', r.status === 200 && r.data.cabins?.length === 2 && r.data.policies && /LHR|Heathrow/.test(JSON.stringify(r.data)), j(r.data));
console.log('  detail sample', JSON.stringify(r.data).slice(0, 1200));
const q = (o) => '/flights/search?' + new URLSearchParams({ adults: '1', children: '0', infants: '0', tripType: 'one_way', ...o });
r = await g.get(q({ origin: 'CAI', destination: 'LHR', departureDate: dep }));
const items = r.data.outbound?.items ?? [];
check('FLT-11', 'guest one-way search returns our flights', r.status === 200 && items.length >= 3, j(r.data));
console.log('  search sample', JSON.stringify(items[0] ?? r.data).slice(0, 900));
r = await g.get(q({ origin: 'CAI', destination: 'LHR', departureDate: day(3) }));
check('FLT-11', 'no match => empty list', r.status === 200 && (r.data.outbound?.items ?? []).length === 0, j(r.data));
r = await g.get(q({ origin: 'CAI', destination: 'LHR', departureDate: dep, adults: '10' }));
check('FLT-11', 'insufficient seats filtered out', r.status === 200 && (r.data.outbound?.items ?? []).length === 0, j(r.data));
r = await g.get(q({ origin: 'CAI', destination: 'LHR', departureDate: dep, minPrice: '25000', maxPrice: '35000' }));
check('FLT-15', 'price filter inclusive', r.status === 200 && (r.data.outbound?.items ?? []).length >= 1 && r.data.outbound.items.every((i) => i.cabins.some((c) => c.priceMinor >= 25000 && c.priceMinor <= 35000)), j(r.data));
r = await g.get(q({ origin: 'CAI', destination: 'LHR', departureDate: dep, minPrice: '50000', maxPrice: '100' }));
check('FLT-15', 'min>max => error', r.status === 400, j(r.data));
for (const sortBy of ['price', 'duration', 'departure_time']) {
  r = await g.get(q({ origin: 'CAI', destination: 'LHR', departureDate: dep, sortBy, sortOrder: 'asc' }));
  check('FLT-15', `sort by ${sortBy}`, r.status === 200, j(r.data));
}
r = await g.get(q({ origin: 'CAI', destination: 'LHR', departureDate: dep, cabinClass: 'business' }));
check('FLT-12c', 'cabin filter', r.status === 200 && (r.data.outbound?.items ?? []).length >= 1, j(r.data));
r = await g.get(q({ origin: 'CAI', destination: 'LHR', departureDate: dep, tripType: 'round_trip', returnDate: ret }));
check('FLT-12a', 'round-trip search returns outbound+return', r.status === 200 && !!(r.data.return ?? r.data.inbound)?.items?.length, j(r.data));
console.log('  rt sample', JSON.stringify(r.data).slice(0, 400));

fs.writeFileSync('/tmp/opencode/e2e/ctx.json', JSON.stringify(ctx));
process.exit(summary() ? 1 : 0);
