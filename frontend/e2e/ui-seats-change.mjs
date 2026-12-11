// UI proof: FLT-28 seat selection and FLT-27 change flight in a real browser.
// API_URL=http://localhost:3001/api WEB_URL=http://localhost:3101 MONGODB_URI=mongodb://localhost:27099/sw_verify2?directConnection=true node e2e/ui-seats-change.mjs
// TEST HOOKS (Stripe key is fake): payment confirmed via confirm-hook.cjs, email verified through mongosh in sw-mongo.
import { execFileSync } from 'node:child_process';
import { Client, backendEnv, check, summary } from './lib.mjs';
import { launch, newCtx, WEB } from './ui-lib.mjs';

const env = backendEnv();
const S = Date.now();
const PW = 'Passw0rd1';
const DB = process.env.MONGO_DB ?? 'sw_verify2';
const mongo = (js) => execFileSync('docker', ['exec', 'sw-mongo', 'mongosh', '--quiet', '--port', '27017', DB, '--eval', js]).toString();
const confirm = (id, owner, amt) => execFileSync('node', [new URL('./confirm-hook.cjs', import.meta.url).pathname, 'flight', id, owner, String(amt), 'USD'], { env: { ...process.env, MONGODB_URI: process.env.MONGODB_URI ?? 'mongodb://localhost:27099/sw_verify2?directConnection=true' }, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n').pop();
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const admin = new Client();
await admin.post('/auth/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD });
const code = 'U' + String.fromCharCode(65 + (S % 26)) + String.fromCharCode(65 + (Math.floor(S / 26) % 26));
const A = (await admin.post('/airlines', { name: `UI Seat Air ${S}`, code })).data.id;
const modEmail = `uiseatmod${S}@ex.com`;
await admin.post('/admin/moderators', { name: 'Seat Mod', email: modEmail, role: 'airline_moderator', providerId: A, temporaryPassword: 'Temp12345' });
const mod = new Client();
await mod.post('/auth/login', { email: modEmail, password: 'Temp12345' });
await mod.patch('/auth/change-password', { currentPassword: 'Temp12345', newPassword: 'Modpass123' });
await mod.post('/auth/login', { email: modEmail, password: 'Modpass123' });
await mod.put(`/airlines/${A}/baggage-policy`, { extraBagPriceMinor: 2500, maxExtraBags: 2 });
await mod.put(`/airlines/${A}/cancellation-policy`, { tiers: [{ daysBeforeDeparture: 14, refundPercent: 90 }] });
const n = String(S % 1000).padStart(3, '0');
const flight = async (hh, d, price, num) => {
  const f = (await mod.post('/flights', { airlineId: A, flightNumber: num, origin: 'CAI', destination: 'LHR', departureLocal: `${day(d)}T${hh}:00`, arrivalLocal: `${day(d)}T${String(+hh + 5).padStart(2, '0')}:00` })).data;
  await mod.post(`/flights/${f.id}/cabins`, { cabinClass: 'economy', seats: 12, priceMinor: price, freeBags: 1, maxBagKg: 23 });
  return f.id;
};
const fA = await flight('10', 40, 20000, `UA${n}`);
const fB = await flight('11', 41, 30000, `UB${n}`);
const fC = await flight('12', 42, 10000, `UC${n}`);

const email = `uiseat${S}@ex.com`;
const me = new Client();
const reg = await me.post('/auth/register', { name: 'Seat Traveler', email, password: PW, acceptTerms: true });
mongo(`db.users.updateOne({email:'${email}'},{$set:{emailVerified:true}})`);
const uid = reg.data._id;

const browser = await launch();
const page = await (await newCtx(browser)).newPage();
page.setDefaultTimeout(20000);
const body = () => page.locator('body').innerText();
try {
  await page.goto(`${WEB}/login`);
  await page.getByLabel(/^email/i).fill(email);
  await page.getByLabel(/^password/i).first().fill(PW);
  await page.getByRole('button', { name: /^log in/i }).click();
  await page.waitForURL(`${WEB}/`);

  // FLT-28 in the booking flow
  await page.goto(`${WEB}/flights/book?outbound=${fA}&cabin=economy&adults=1&children=0&infants=0`);
  await page.getByRole('button', { name: /reserve seats/i }).click();
  await page.getByLabel('Full name').fill('Seat Traveler');
  await page.getByLabel('Date of birth').fill('1990-05-05');
  await page.getByLabel(/passport or id/i).fill('P1234567');
  await page.locator('[data-seat="1B"]').waitFor();
  check('FLT-28', 'seat map shown in the booking flow', (await page.locator('[data-seat]').count()) === 12);
  await page.locator('[data-seat="1B"]').click();
  check('FLT-28', 'chosen seat is highlighted and named on the passenger button', (await page.locator('[data-seat="1B"]').getAttribute('aria-pressed')) === 'true' && /Seat Traveler: 1B/.test(await body()));
  await page.getByRole('button', { name: /continue to payment/i }).click();
  await page.waitForURL(/\/checkout\/flight\//);
  const bookingId = page.url().split('/checkout/flight/')[1].split(/[/?]/)[0];
  const seatsAfter = (await me.post('/auth/login', { email, password: PW }), (await me.get(`/flight-bookings/${bookingId}`)).data.seats);
  check('FLT-28', 'seat saved with the booking', seatsAfter?.[0]?.seat === '1B', JSON.stringify(seatsAfter));
  await me.post(`/bookings/flight/${bookingId}/accept-policies`, {});
  check('PAY', 'booking confirmed (test hook)', confirm(bookingId, uid, 20000) === 'confirmed');

  // seats on the booking detail
  await page.goto(`${WEB}/flights/bookings/${bookingId}`);
  await page.getByTestId('booking-seats').waitFor();
  await page.locator('[data-testid="booking-seats"] [data-seat="1B"]').waitFor();
  check('FLT-28', 'booking detail shows the seat map with my seat selected', (await page.locator('[data-testid="booking-seats"] [data-seat="1B"]').getAttribute('aria-pressed')) === 'true');
  await page.locator('[data-testid="booking-seats"] [data-seat="2C"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="booking-seats"] [data-seat="2C"]')?.getAttribute('aria-pressed') === 'true' && document.querySelector('[data-testid="booking-seats"] [data-seat="1B"]')?.getAttribute('aria-pressed') === 'false');
  check('FLT-28', 'changing the seat on the detail page moves it', (await me.get(`/flight-bookings/${bookingId}`)).data.seats[0].seat === '2C');

  // FLT-27: dearer flight -> pay difference
  await page.getByRole('button', { name: /change flight/i }).click();
  const NEXT = 'UB';
  await page.getByLabel('New date').fill(day(41));
  await page.getByRole('button', { name: /^search$/i }).click();
  await page.getByTestId('change-options').getByText(new RegExp(`UB${n}`)).waitFor();
  check('FLT-27', 'alternatives on the same route listed with price difference', new RegExp(`UB${n}`).test(await page.getByTestId('change-options').innerText()) && /Pay .*100.* more/.test(await page.getByTestId('change-options').innerText()), await page.getByTestId('change-options').innerText());
  await page.getByTestId('change-options').getByRole('button').filter({ hasText: new RegExp(`${NEXT}${n}`) }).click();
  await page.getByTestId('change-summary').waitFor();
  check('FLT-27', 'summary shows old, new and difference', /Difference/.test(await page.getByTestId('change-summary').innerText()));
  await page.getByRole('button', { name: /confirm and pay/i }).click();
  await page.waitForURL(/\/checkout\/flight\//);
  await page.waitForFunction(() => /100\.00/.test(document.body.innerText));
  const changeId = page.url().split('/checkout/flight/')[1].split(/[/?]/)[0];
  check('FLT-27', 'dearer change goes to the payment page for the difference', changeId !== bookingId && /100\.00|\$100/.test(await body()), (await body()).slice(0, 300));
  await page.goto(`${WEB}/flights/bookings/${bookingId}`);
  await page.getByText(/waiting for payment/i).first().waitFor();
  check('FLT-27', 'pending change shown on booking, flight unchanged', /waiting for payment/i.test(await body()) && /UA\d+/.test(await body()));
  await me.post(`/bookings/flight/${changeId}/accept-policies`, {});
  check('FLT-27', 'difference paid (test hook)', confirm(changeId, uid, 10000) === 'confirmed');
  await page.goto(`${WEB}/flights/bookings/${bookingId}`);
  await page.getByText('Flight changed').waitFor();
  check('FLT-27', 'booking now on the new flight with change history', /UB\d+/.test(await body()) && /Paid .*100.* more/.test(await body()), (await body()).slice(0, 500));

  // cheaper flight: applied at once, refund
  await page.getByRole('button', { name: /change flight/i }).click();
  const NEXT2 = 'UC';
  await page.getByLabel('New date').fill(day(42));
  await page.getByRole('button', { name: /^search$/i }).click();
  await page.getByTestId('change-options').waitFor();
  await page.getByTestId('change-options').getByRole('button').filter({ hasText: new RegExp(`${NEXT2}${n}`) }).click();
  check('FLT-27', 'cheaper flight summary says it is refunded', /refunded/i.test(await page.getByTestId('change-summary').innerText()));
  await page.getByRole('button', { name: /confirm change/i }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  const d = (await me.get(`/flight-bookings/${bookingId}`)).data;
  check('FLT-27', 'cheaper change applied at once, total reduced', d.legs[0].flightNumber.startsWith('UC') && d.totalPriceMinor === 10000, JSON.stringify(d.legs[0].flightNumber));
  await page.screenshot({ path: '/tmp/opencode/ui-seat-change.png', fullPage: true });
} catch (e) {
  check('UI', 'script finished without error', false, `${e.message}\n${(await body()).slice(0, 600)}`);
  await page.screenshot({ path: '/tmp/opencode/ui-seat-change-fail.png', fullPage: true });
}
await browser.close();
process.exit(summary() ? 1 : 0);
