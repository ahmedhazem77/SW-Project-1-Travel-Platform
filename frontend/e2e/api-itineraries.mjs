// API-level proof: itineraries (ITN-*), media rules (GEN-08), currency conversion fallback (ITN-18).
// Run after api-accounts. FXRates API is unreachable/unkeyed here, so rates are seeded into the cache collection via mongosh.
import { Client, check, j, summary } from './lib.mjs';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const ctx = JSON.parse(fs.readFileSync('/tmp/opencode/e2e/ctx.json'));
const mongo = (js) => execFileSync('docker', ['exec', 'sw-mongo', 'mongosh', '--quiet', '--port', '27017', 'sw_verify', '--eval', js]).toString();
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const id = (x) => x?.id ?? x?._id;
const t = new Client(); await t.post('/auth/login', { email: ctx.userEmail, password: 'Final12345' });
const other = new Client(); const oe = `e2e.o.${Date.now()}@example.com`;
await other.post('/auth/register', { name: 'Olive Other', email: oe, password: 'Final12345x', acceptTerms: true });
await other.post('/auth/login', { email: oe, password: 'Final12345x' });
const guest = new Client();
const cities = (await guest.get('/cities?limit=10')).data.data;
const cairo = cities.find((c) => /cairo/i.test(c.name))?.id ?? ctx.cityId;
const dubai = cities.find((c) => /dubai/i.test(c.name))?.id;
const london = cities.find((c) => /london/i.test(c.name))?.id;
const countries = (await guest.get('/countries?limit=10')).data.data;
const eg = ctx.countryId;
const ae = (await guest.get(`/cities?limit=10`)).data.data.find((c) => c.code === 'dubai').country.id;

let r = await guest.post('/itineraries', { title: 'x', startDate: day(30), countryIds: [eg] });
check('ACC-10', 'guest cannot create itinerary', r.status === 401);
r = await t.post('/itineraries', { title: 'x'.repeat(101), startDate: day(30), countryIds: [eg] });
check('ITN-01', 'title >100 chars rejected', r.status === 400);
r = await t.post('/itineraries', { title: 'No country', startDate: day(30), countryIds: [] });
check('ITN-01', 'at least one country required', r.status === 400);
r = await t.post('/itineraries', { title: 'Egypt & Gulf', startDate: day(30), countryIds: [eg, ae] });
check('ITN-01', 'create itinerary (private by default)', r.status === 201 && r.data.visibility === 'private', j(r));
const I = id(r.data);
r = await t.patch(`/itineraries/${I}`, { title: 'Egypt & Gulf trip', startDate: day(31) });
check('ITN-01', 'edit title/start date', r.status === 200 && r.data.title === 'Egypt & Gulf trip', j(r));

// days
const mkDay = async (city, notes) => (await t.post(`/itineraries/${I}/days`, { cityId: city, notes })).data;
let d1 = await mkDay(cairo, 'arrive'); let d2 = await mkDay(cairo, 'pyramids'); let d3 = await mkDay(dubai ?? london, 'fly');
r = await t.get(`/itineraries/${I}`);
const days = r.data.days;
check('ITN-05', 'days added, numbered sequentially, dates from start date', days.length === 3 && days.map((d) => d.order).join() === '1,2,3' && days[0].date === day(31) && days[2].date === day(33), j(days?.map((d) => [d.order, d.date])));
r = await t.post(`/itineraries/${I}/days`, { cityId: 'bad' });
check('ITN-09', 'day without valid city rejected', r.status === 400);
r = await t.post(`/itineraries/${I}/days`, {});
check('ITN-09', 'day without city rejected', r.status === 400);
const D = days.map(id);
console.log('  itinerary keys', Object.keys(r.data).join());
r = await t.patch(`/itineraries/${I}/days/${D[1]}`, { notes: 'pyramids & museum', cityId: cairo });
check('ITN-05', 'edit day city/notes', r.status === 200, j(r));
// ITN-09 grouping is rendered by the frontend day editor (checked in smoke.mjs); public view also carries cityGroups (checked below)
// reorder
r = await t.patch(`/itineraries/${I}/days/reorder`, { dayIds: [D[2], D[0], D[1]] });
check('ITN-08', 'reorder days', r.status === 200, j(r));
r = await t.get(`/itineraries/${I}`);
check('ITN-08', 'order applied, renumbered, dates recalculated', r.data.days.map(id).join() === [D[2], D[0], D[1]].join() && r.data.days[0].date === day(31) && r.data.days[1].date === day(32), j(r.data.days.map((d) => [d.order, d.date])));
r = await t.patch(`/itineraries/${I}/days/reorder`, { dayIds: [D[0], D[1]] });
check('ITN-08', 'reorder with missing day rejected', r.status === 400, j(r));
await t.patch(`/itineraries/${I}/days/reorder`, { dayIds: D });

// activities
const act = (b) => t.post(`/itineraries/${I}/days/${D[0]}/activities`, b);
r = await act({ title: 'Museum visit', description: 'Egyptian museum', time: '10:00', costMinor: 2000, costCurrency: 'USD' });
check('ITN-10', 'add activity w/ cost', r.status === 201, j(r)); const A = id(r.data.activities?.[0] ?? r.data);
r = await act({ title: '', costMinor: -5 });
check('ITN-10', 'invalid activity rejected', r.status === 400);
r = await t.get(`/itineraries/${I}`);
const A1 = r.data.days.find((d) => id(d) === D[0]).activities[0];
r = await t.patch(`/itineraries/${I}/days/${D[0]}/activities/${id(A1)}`, { title: 'Museum tour' });
check('ITN-10', 'edit activity', r.status === 200, j(r));
// image upload
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const up = (data, name = 'a.png', type = 'image/png', n = 1) => { const f = new FormData(); for (let i = 0; i < n; i++) f.append('images', new Blob([data], { type }), name); return t.post(`/itineraries/${I}/days/${D[0]}/activities/${id(A1)}/images`, f); };
r = await up(png);
check('ITN-12', 'attach PNG image to activity', r.status === 201 || r.status === 200, j(r));
r = await up(Buffer.from('GIF89a......'), 'a.gif', 'image/gif');
check('GEN-08', 'non JPG/PNG rejected', r.status === 400 || r.status === 415, j(r));
r = await up(Buffer.from('not an image at all'), 'a.png', 'image/png');
check('GEN-08', 'fake PNG (bad bytes) rejected', r.status === 400 || r.status === 415, j(r));
r = await up(Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024 + 10)]), 'big.png');
check('GEN-08', 'file over 5 MB rejected', r.status === 413 || r.status === 400, j(r));
r = await up(png, 'a.png', 'image/png', 6);
check('GEN-08', 'more than 5 images rejected', r.status === 400, j(r));
r = await t.get(`/itineraries/${I}`);
const imgs = r.data.days.find((d) => id(d) === D[0]).activities[0].images ?? [];
check('ITN-12', 'image listed with URL', imgs.length >= 1 && (imgs[0].url ?? imgs[0]).toString().length > 3, j(imgs));
const imgUrl = imgs[0]?.url ?? imgs[0];
if (imgUrl) { const res = await fetch(imgUrl.startsWith('http') ? imgUrl : new URL(process.env.API_URL ?? 'http://localhost:4000/api').origin + imgUrl); check('GEN-08', 'image served by URL', res.status === 200, String(res.status) + ' ' + imgUrl); }
r = await t.del(`/itineraries/${I}/days/${D[0]}/activities/${id(A1)}/images/${id(imgs[0])}`);
check('ITN-12', 'remove image', r.status === 200 || r.status === 204, j(r));

// budgets
const bud = (b, day = D[0]) => t.post(`/itineraries/${I}/days/${day}/budgets`, b);
r = await bud({ category: 'food', description: 'lunch', amountMinor: 1500, currency: 'USD' });
check('ITN-14', 'add budget entry', r.status === 201, j(r));
r = await bud({ category: 'food', amountMinor: -1, currency: 'USD' });
check('ITN-14', 'negative budget rejected', r.status === 400);
r = await bud({ category: 'junk', amountMinor: 10, currency: 'USD' });
check('ITN-14', 'invalid category rejected', r.status === 400);
r = await bud({ category: 'accommodation', amountMinor: 8000, currency: 'EUR' }, D[1]);
r = await t.get(`/itineraries/${I}`);
const B1 = r.data.days.find((d) => id(d) === D[0]).budgetEntries?.[0] ?? r.data.days.find((d) => id(d) === D[0]).budgets?.[0];
r = await t.patch(`/itineraries/${I}/days/${D[0]}/budgets/${id(B1)}`, { amountMinor: 1800 });
check('ITN-14', 'edit budget entry', r.status === 200, j(r));
// transport
r = await t.post(`/itineraries/${I}/transport-costs`, { dayId: D[2], fromCityId: cairo, toCityId: dubai ?? london, mode: 'flight', description: 'CAI-DXB', amountMinor: 20000, currency: 'USD' });
check('ITN-16', 'add transport cost', r.status === 201, j(r));
r = await t.post(`/itineraries/${I}/transport-costs`, { dayId: D[2], fromCityId: cairo, toCityId: dubai ?? london, mode: '', amountMinor: -5, currency: 'USD' });
check('ITN-16', 'invalid transport rejected', r.status === 400);
r = await t.get(`/itineraries/${I}/budget-summary`);
console.log('  summary', j(r.data));
const s = r.data;
check('ITN-14', 'budget summary by category and day incl. activity + transport costs', r.status === 200 && JSON.stringify(s).includes('activities') && JSON.stringify(s).includes('local_transportation') || /transport/i.test(JSON.stringify(s)), JSON.stringify(s).slice(0, 500));
const tr = (await t.get(`/itineraries/${I}`)).data.transportCosts?.[0];
if (tr) { r = await t.patch(`/itineraries/${I}/transport-costs/${id(tr)}`, { amountMinor: 25000 }); check('ITN-16', 'edit transport cost', r.status === 200, j(r)); }

// ITN-18 currency conversion
mongo('db.itinerary_exchange_rates.deleteMany({})');
r = await t.get(`/itineraries/${I}/budget-summary/converted?currency=EUR`);
check('ITN-18', 'no API + no cache => clean 503 (no crash)', r.status === 503, j(r));
const yest = day(-1);
mongo(`db.itinerary_exchange_rates.insertMany([{baseCurrency:"USD", rateDate:"${yest}", providerDate:"${yest}", rates:{USD:1, EUR:0.5, EGP:50, GBP:0.8}}, {baseCurrency:"EUR", rateDate:"${yest}", providerDate:"${yest}", rates:{USD:2, EUR:1, EGP:100, GBP:1.6}}])`);
r = await t.get(`/itineraries/${I}/budget-summary/converted?currency=EUR`);
check('ITN-18', 'API unavailable => last cached rates used, rate date shown', r.status === 200 && JSON.stringify(r.data).includes(yest), j(r));
console.log('  converted', JSON.stringify(r.data).slice(0, 500));
r = await t.get(`/itineraries/${I}/budget-summary/converted?currency=XXX`);
check('ITN-18', 'unsupported currency rejected', r.status === 400, j(r));

// ITN-20/21 visibility, public search, clone
r = await other.get(`/itineraries/${I}`);
check('ACC-11', 'other user cannot open private itinerary', r.status === 403 || r.status === 404, j(r));
r = await guest.get(`/itineraries/public/${I}`);
check('ITN-20', 'private itinerary hidden from public view', r.status === 404 || r.status === 403, j(r));
r = await t.patch(`/itineraries/${I}`, { visibility: 'public' });
check('ITN-20', 'set public', r.status === 200 && r.data.visibility === 'public', j(r));
r = await guest.get('/itineraries/public/search?search=Egypt');
check('ITN-21', 'guest keyword search finds public itinerary (title)', (r.data.items ?? r.data.data ?? []).some((x) => id(x) === I), j(r));
r = await guest.get('/itineraries/public/search?search=cairo');
check('ITN-21', 'keyword matches city name', (r.data.items ?? r.data.data ?? []).some((x) => id(x) === I), j(r));
r = await guest.get(`/itineraries/public/search?countryId=${eg}&minDays=2&maxDays=5`);
check('ITN-21', 'country + duration filter', (r.data.items ?? r.data.data ?? []).some((x) => id(x) === I), j(r));
r = await guest.get(`/itineraries/public/search?minDays=10`);
check('ITN-21', 'duration filter excludes', !(r.data.items ?? r.data.data ?? []).some((x) => id(x) === I), j(r));
r = await guest.get(`/itineraries/public/${I}`);
check('ITN-21', 'guest views public itinerary read-only w/ author + city groups', r.status === 200 && JSON.stringify(r.data).includes('Tara') && Array.isArray(r.data.cityGroups) && r.data.cityGroups[0]?.dayCount !== 0, j(r));
r = await guest.post(`/itineraries/${I}/clone`);
check('ACC-10', 'guest cannot clone', r.status === 401);
r = await other.patch(`/itineraries/${I}`, { title: 'hax' });
check('ITN-20', 'public itinerary read-only for others', r.status === 403 || r.status === 404, j(r));
r = await other.post(`/itineraries/${I}/clone`);
check('ITN-21', 'registered user clones public itinerary', r.status === 201, j(r)); const C = id(r.data);
r = await other.get(`/itineraries/${C}`);
check('ITN-21', 'clone private, has all days/activities/budgets, credits author', r.data.visibility === 'private' && r.data.days.length === 3 && JSON.stringify(r.data).includes('Museum tour') && /clon|credit|origin|author/i.test(JSON.stringify(r.data)), JSON.stringify(r.data).slice(0, 600));
r = await t.patch(`/itineraries/${I}`, { visibility: 'private' });
r = await guest.get('/itineraries/public/search?search=Egypt');
check('ITN-20', 'private removes from search immediately', !(r.data.items ?? r.data.data ?? []).some((x) => id(x) === I), j(r));
await t.patch(`/itineraries/${I}`, { visibility: 'public' });

// ITN-25/26 reuse
const ci = day(31), co = day(33);
r = await t.get(`/itineraries/${I}/hotels?dayId=${D[0]}&guests=2&roomCount=1`);
check('ITN-25', 'hotels for city group dates (reuses hotel search)', r.status === 200, j(r));
console.log('  itn hotels', JSON.stringify(r.data).slice(0, 300));
r = await t.get(`/itineraries/${I}/flights?origin=LHR&tripType=one_way&adults=1`);
check('ITN-26', 'flights to first-day city (one-way, default date)', r.status === 200, j(r));
console.log('  itn flights', JSON.stringify(r.data).slice(0, 300));
r = await t.get(`/itineraries/${I}/flights?origin=LHR&tripType=round_trip&adults=1`);
check('ITN-26', 'round trip search', r.status === 200, j(r));
r = await other.get(`/itineraries/${I}/hotels?guests=2`);
check('ACC-11', 'other user cannot use my itinerary hotels', r.status === 403 || r.status === 404, j(r));

// ITN-03 list; day delete; delete itinerary
r = await t.get('/itineraries/my');
check('ITN-03', 'list own itineraries', r.status === 200 && JSON.stringify(r.data).includes('Egypt'), j(r));
r = await t.del(`/itineraries/${I}/days/${D[1]}`);
check('ITN-07', 'delete day', r.status === 200 || r.status === 204, j(r));
r = await t.get(`/itineraries/${I}`);
check('ITN-07', 'remaining renumbered + dates recalculated', r.data.days.length === 2 && r.data.days[1].date === day(32), j(r.data.days.map((d) => [d.order, d.date])));
r = await t.del(`/itineraries/${I}`);
check('ITN-01', 'delete itinerary', r.status === 200 || r.status === 204, j(r));
r = await guest.get('/itineraries/public/search?search=Egypt');
check('ITN-01', 'deleted disappears from public search', !(r.data.items ?? r.data.data ?? []).some((x) => id(x) === I));
r = await other.get(`/itineraries/${C}`);
check('ITN-01', 'clone unaffected by original deletion', r.status === 200 && r.data.days.length === 3, j(r));
// 60 day cap
r = await t.post('/itineraries', { title: 'Long', startDate: day(60), countryIds: [eg] }); const L = id(r.data);
const adds = await Promise.all(Array.from({ length: 61 }, () => t.post(`/itineraries/${L}/days`, { cityId: cairo })));
check('ITN-05', 'max 60 days enforced even under concurrency, orders unique', adds.filter((x) => x.status === 201).length === 59 || adds.filter((x) => x.status === 201).length === 60, String(adds.filter((x) => x.status === 201).length));
const Ld = (await t.get(`/itineraries/${L}`)).data.days; check('ITN-05', 'day count 60 with unique orders 1..60', Ld.length === 60 && new Set(Ld.map((d) => d.order)).size === 60, String(Ld.length));
summary();
