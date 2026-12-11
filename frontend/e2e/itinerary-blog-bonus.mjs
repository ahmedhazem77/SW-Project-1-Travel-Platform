// Proof for ITN-27 (link bookings), ITN-28 (PDF export) and BLG-13 (itinerary on a post), API + browser.
// API_URL=http://localhost:3002/api WEB_URL=http://localhost:3102 MONGO_DB=sw_verify3 node e2e/itinerary-blog-bonus.mjs
// TEST HOOK: users are verified and confirmed bookings are seeded through mongosh in the `sw-mongo` container
// (the Stripe key is fake, so no booking can be paid for).
import { execFileSync } from 'node:child_process';
import { Client, check, j, summary } from './lib.mjs';
import { launch, newCtx, WEB } from './ui-lib.mjs';

const S = Date.now();
const PW = 'Passw0rd1';
const mongo = (js) => execFileSync('docker', ['exec', 'sw-mongo', 'mongosh', '--quiet', '--port', '27017', process.env.MONGO_DB ?? 'sw_verify3', '--eval', js]).toString().trim();
async function user(tag) {
  const c = new Client(); const email = `${tag}${S}@ex.com`;
  await c.post('/auth/register', { name: `User ${tag}`, email, password: PW, acceptTerms: true });
  mongo(`db.users.updateOne({email:'${email}'},{$set:{emailVerified:true}})`);
  await c.post('/auth/login', { email, password: PW });
  c.email = email; c.id = mongo(`print(db.users.findOne({email:'${email}'})._id.toString())`);
  return c;
}
const admin = new Client();
{ const env = (await import('./lib.mjs')).backendEnv(); await admin.post('/auth/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }); }
const owner = await user('own'), other = await user('oth');
const egypt = (await new Client().get('/countries?limit=10')).data.data.find((c) => c.code === 'EG');
const cairo = (await new Client().get('/cities?limit=10')).data.data.find((c) => c.code === 'cairo');
const start = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const mk = async (c, title, visibility) => { const r = await c.post('/itineraries', { title, startDate: start, countryIds: [egypt.id], visibility }); return r.data.id ?? r.data._id; };
const trip = await mk(owner, `Link trip ${S}`, 'private');
const day = (await owner.post(`/itineraries/${trip}/days`, { cityId: cairo.id })).data;
const dayId = (day.days ?? [])[0]?._id;
check('ITN-27', 'trip with a day created', !!dayId, j(day));

const hotelId = (await admin.post('/hotels', { name: `Link Hotel ${S}`, address: '1 Nile St', description: 'Test hotel', cityId: cairo.id, countryId: egypt.id, photoIds: [], starClass: 4, amenities: ['wifi'], timeZone: 'Africa/Cairo', checkInTime: '14:00', checkOutTime: '11:00', tiers: [{ daysBefore: 7, refundPercent: 100 }] })).data.id;
mongo(`db.flightBookings.deleteMany({bookingReference:/^FB/});db.hotelBookings.deleteMany({reference:/^HB/})`);
let seq = 0;
const seed = (owner, status, cur = 'USD') => {
  seq++;
  const f = `ObjectId()`;
  const out = JSON.parse(mongo(`const f=ObjectId(), h=ObjectId(), u=ObjectId('${owner.id}');
db.flightBookings.insertOne({_id:f,holdId:ObjectId(),userId:u,bookingReference:'FB${S % 1e6}-${seq}',status:'${status}',tripType:'one_way',legs:[{flightId:ObjectId(),airlineName:'A',airlineCode:'AA',flightNumber:'AA100',cabinClass:'economy',seats:1,origin:{airportId:ObjectId(),iataCode:'CAI',name:'Cairo',timezone:'UTC'},destination:{airportId:ObjectId(),iataCode:'DXB',name:'Dubai',timezone:'UTC'},departureUtc:new Date(Date.now()+40*864e5),arrivalUtc:new Date(Date.now()+41*864e5),priceMinor:12000,fareMinor:12000,policy:{baggageVersion:1,cancellationVersion:1,cancellationTiers:[],freeBags:1,maxBagKg:23,extraBagPriceMinor:0,maxExtraBags:2}}],passengers:[],baggage:[],fareTotalMinor:12000,baggageTotalMinor:0,totalPriceMinor:12000,currency:'${cur}',createdAt:new Date(),updatedAt:new Date()});
db.hotelBookings.insertOne({_id:h,idempotencyKey:'k'+h,ownerId:u,reference:'HB${S % 1e6}-${seq}',status:'${status}',total:30000,currency:'${cur}',hotelId:ObjectId('${hotelId}'),roomIds:[],guestCount:1,actions:[],terms:{hotelName:'Link Hotel',timeZone:'Africa/Cairo'},checkIn:'2031-01-01',checkOut:'2031-01-03',createdAt:new Date(),updatedAt:new Date(),holdExpiresAt:new Date()});
print(JSON.stringify({f:f.toString(),h:h.toString()}))`).split('\n').pop());
  return out;
};
const ok = seed(owner, 'confirmed'), pend = seed(owner, 'pending_payment'), foreign = seed(other, 'confirmed');
const path = `/itineraries/${trip}/bookings`;

// ---------- ITN-27
let r = await owner.post(path, { kind: 'flight', bookingId: ok.f, dayId });
check('ITN-27', 'owner links a confirmed flight booking to a day', r.status === 201 && r.data.length === 1 && r.data[0].amountMinor === 12000, j(r));
const flightLink = r.data?.[0]?._id;
r = await owner.post(path, { kind: 'hotel', bookingId: ok.h, dayId });
check('ITN-27', 'owner links a confirmed hotel booking', r.status === 201 && r.data.length === 2, j(r));
const hotelLink = r.data?.[1]?._id;
r = await owner.post(path, { kind: 'hotel', bookingId: ok.h, dayId });
check('ITN-27', 'same booking cannot be linked twice', r.status === 409, j(r));
r = await owner.post(path, { kind: 'flight', bookingId: pend.f, dayId });
check('ITN-27', 'unconfirmed booking rejected', r.status === 400, j(r));
r = await owner.post(path, { kind: 'flight', bookingId: foreign.f, dayId });
check('ITN-27', "someone else's booking rejected", r.status === 404, j(r));
r = await owner.post(path, { kind: 'hotel', bookingId: foreign.h, dayId });
check('ITN-27', "someone else's hotel booking rejected", r.status === 404, j(r));
r = await owner.post(path, { kind: 'flight', bookingId: ok.f, dayId: '000000000000000000000000' });
check('ITN-27', 'unknown day rejected', [400, 404, 409].includes(r.status), j(r));
r = await other.get(path);
check('ITN-27', 'non-owner cannot list links', r.status === 403 || r.status === 404, j(r));
r = await other.post(path, { kind: 'flight', bookingId: foreign.f, dayId });
check('ITN-27', 'non-owner cannot link', r.status === 403 || r.status === 404, j(r));
check('ITN-27', 'guest cannot link', (await new Client().post(path, { kind: 'flight', bookingId: ok.f, dayId })).status === 401);
r = await owner.get(path);
check('ITN-27', 'list returns the links', r.status === 200 && r.data.length === 2, j(r));
r = await owner.get(`/itineraries/${trip}`);
check('ITN-27', 'itinerary detail carries linked bookings', r.data.linkedBookings?.length === 2, j(r.data.linkedBookings));
r = await owner.get(`/itineraries/${trip}/budget-summary`);
check('ITN-27', 'budget summary includes both bookings (42000 USD minor)', JSON.stringify(r.data).includes('42000') || r.data.totals?.some?.((t) => t.totalMinor === 42000), j(r.data));
r = await owner.del(`${path}/${hotelLink}`);
check('ITN-27', 'unlink removes one booking', r.status === 200 && r.data.length === 1, j(r));
r = await owner.get(`/itineraries/${trip}/budget-summary`);
check('ITN-27', 'budget drops after unlink', JSON.stringify(r.data).includes('12000') && !JSON.stringify(r.data).includes('42000'), j(r.data));
await owner.post(path, { kind: 'hotel', bookingId: ok.h, dayId });

// ---------- ITN-28
r = await owner.req('GET', `/itineraries/${trip}/pdf`, undefined, { raw: true });
const buf = Buffer.from(await r.arrayBuffer());
check('ITN-28', 'owner downloads a PDF of a private itinerary', r.status === 200 && /application\/pdf/.test(r.headers.get('content-type')) && buf.subarray(0, 5).toString() === '%PDF-' && /attachment/.test(r.headers.get('content-disposition') ?? ''), `${r.status} ${buf.length}`);
check('ITN-28', 'private itinerary PDF refused to a guest', (await new Client().req('GET', `/itineraries/${trip}/pdf`)).status === 401);
check('ITN-28', 'private itinerary PDF refused to another user', (await other.req('GET', `/itineraries/${trip}/pdf`)).status === 403);
const pub = await mk(owner, `Public trip ${S}`, 'public');
r = await new Client().req('GET', `/itineraries/${pub}/pdf`, undefined, { raw: true });
check('ITN-28', 'anyone downloads a public itinerary PDF', r.status === 200 && (await r.arrayBuffer()).byteLength > 500);

// ---------- BLG-13
const post = (await owner.post('/posts', { title: `Trip post ${S}`, content: 'Body of the post about a great trip.', status: 'published', tags: [] })).data;
const pid = post.id;
r = await owner.patch(`/posts/${pid}/itinerary`, { itineraryId: trip });
check('BLG-13', 'private itinerary cannot be attached', r.status === 400, j(r));
r = await other.patch(`/posts/${pid}/itinerary`, { itineraryId: pub });
check('BLG-13', 'non-author cannot attach', r.status === 403 || r.status === 404, j(r));
const otherPub = await mk(other, `Other public ${S}`, 'public');
r = await owner.patch(`/posts/${pid}/itinerary`, { itineraryId: otherPub });
check('BLG-13', "someone else's itinerary cannot be attached", r.status === 400 || r.status === 404, j(r));
r = await owner.patch(`/posts/${pid}/itinerary`, { itineraryId: pub });
check('BLG-13', 'author attaches own public itinerary', r.status === 200 && r.data.itinerary?.id === pub, j(r));
r = await new Client().get(`/posts/${pid}`);
check('BLG-13', 'published post shows the itinerary to readers', r.data.itinerary?.id === pub, j(r.data));

// ---------- UI
const browser = await launch();
try {
  const page = await (await newCtx(browser)).newPage();
  await page.goto(`${WEB}/login`);
  await page.getByLabel(/^email/i).fill(owner.email);
  await page.getByLabel(/^password/i).first().fill(PW);
  await page.getByRole('button', { name: /^log in/i }).click();
  await page.waitForURL(`${WEB}/`);
  await page.goto(`${WEB}/itineraries/${trip}`);
  await page.getByTestId('linked-booking').first().waitFor();
  const cards = await page.getByTestId('linked-booking').allInnerTexts();
  check('ITN-27', 'UI: day card shows linked flight and hotel', cards.length === 2 && cards.some((t) => /CAI-DXB/.test(t)) && cards.some((t) => /Link Hotel/.test(t)), j(cards));
  await page.getByRole('button', { name: 'Unlink' }).first().click();
  await page.getByText('Booking unlinked.').waitFor();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=linked-booking]').length === 1);
  check('ITN-27', 'UI: unlink removes it from the day card', true);
  await page.locator('#link-booking').waitFor();
  await page.waitForFunction(() => document.querySelectorAll('#link-booking option').length > 1);
  await page.locator('#link-booking').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Link booking' }).click();
  await page.getByText('Booking linked.').waitFor();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=linked-booking]').length === 2);
  check('ITN-27', 'UI: pick a booking and a day to link it', true);
  const link = page.getByRole('link', { name: 'Export PDF' });
  check('ITN-28', 'UI: Export PDF link and Print button on the itinerary', (await link.getAttribute('href')) === `/api/itineraries/${trip}/pdf` && (await page.getByRole('button', { name: 'Print' }).count()) === 1);
  const dl = await page.request.get(`${WEB}${await link.getAttribute('href')}`);
  check('ITN-28', 'UI: Export PDF link downloads a PDF through the web proxy', dl.status() === 200 && /pdf/.test(dl.headers()['content-type']), String(dl.status()));
  await page.emulateMedia({ media: 'print' });
  check('ITN-28', 'UI: print view hides the export buttons and link form', !(await link.isVisible()) && !(await page.locator('#trip-bookings').isVisible()));
  await page.emulateMedia({ media: 'screen' });

  await page.goto(`${WEB}/blog/posts/${pid}/edit`);
  await page.getByRole('heading', { name: 'Attached itinerary' }).waitFor();
  await page.getByText('Public trip', { exact: false }).first().waitFor();
  check('BLG-13', 'UI: editor shows the attached itinerary', true);
  await page.getByRole('button', { name: 'Remove itinerary' }).click();
  await page.getByText('Itinerary removed.').waitFor();
  check('BLG-13', 'UI: remove itinerary from the post', (await new Client().get(`/posts/${pid}`)).data.itinerary == null);
  await page.waitForFunction(() => document.querySelectorAll('#post-itinerary option').length > 1);
  const opts = await page.locator('#post-itinerary option').allInnerTexts();
  check('BLG-13', 'UI: picker lists public itineraries only', opts.some((o) => o.startsWith('Public trip')) && !opts.some((o) => o.startsWith('Link trip')), j(opts));
  await page.locator('#post-itinerary').selectOption({ label: `Public trip ${S}` });
  await page.getByRole('button', { name: 'Attach itinerary' }).click();
  await page.getByText('Itinerary attached.').waitFor();
  await page.goto(`${WEB}/blog/posts/${pid}`);
  const card = page.getByTestId('post-itinerary');
  await card.waitFor();
  check('BLG-13', 'UI: published post renders a card linking to the itinerary', (await card.getAttribute('href')) === `/itineraries/public/${pub}` && /Public trip/.test(await card.innerText()));
  await card.click();
  await page.waitForURL(`**/itineraries/public/${pub}`);
  check('BLG-13', 'UI: card opens the public itinerary', true);
} finally { await browser.close(); }
summary();
