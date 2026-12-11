// UI proof for ACC-02, ACC-07, BON-01, BON-02 in a real browser.
// API_URL=http://localhost:3001/api WEB_URL=http://localhost:3101 MAIL_API=http://localhost:8125 node e2e/ui-bonus.mjs
import { execFileSync } from 'node:child_process';
import { Client, backendEnv, check, linkToken, mailTo, summary } from './lib.mjs';
import { launch, newCtx, WEB } from './ui-lib.mjs';

const env = backendEnv();
const S = Date.now();
const PW = 'Passw0rd1';
const NEW_PW = 'Newpass99x';
const mongo = (js) => execFileSync('docker', ['exec', 'sw-mongo', 'mongosh', '--quiet', '--port', '27017', process.env.MONGO_DB ?? 'sw_verify2', '--eval', js]).toString();

const admin = new Client();
await admin.post('/auth/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD });
const cities = (await new Client().get('/cities?limit=10')).data.data;
const countries = (await new Client().get('/countries?limit=10')).data.data;
const cairo = cities.find((c) => c.code === 'cairo'); const egypt = countries.find((c) => c.code === 'EG');
const hotelName = `UI Fav Hotel ${S}`;
const hotel = await admin.post('/hotels', { name: hotelName, address: '1 Nile St', description: 'Test hotel', cityId: cairo.id, countryId: egypt.id, photoIds: [], starClass: 4, amenities: ['wifi'], timeZone: 'Africa/Cairo', checkInTime: '14:00', checkOutTime: '11:00', tiers: [{ daysBefore: 7, refundPercent: 100 }] });
const hotelId = hotel.data.id;
const author = new Client();
const ae = `uiauth${S}@ex.com`;
await author.post('/auth/register', { name: 'Author', email: ae, password: PW, acceptTerms: true });
await author.post('/auth/login', { email: ae, password: PW });
const tripTitle = `UI public trip ${S}`;
const day = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const trip = await author.post('/itineraries', { title: tripTitle, startDate: day, countryIds: [egypt.id], visibility: 'public' });
const tripId = trip.data.id ?? trip.data._id;

const browser = await launch();
const ctx = await newCtx(browser);
const page = await ctx.newPage();
const email = `uiver${S}@ex.com`;
try {
  // ACC-02: register through the UI, banner, verify through the mailed link
  await page.goto(`${WEB}/register`);
  await page.getByLabel(/^name/i).fill('Ui Verify');
  await page.getByLabel(/^email/i).fill(email);
  await page.getByLabel(/^password/i).first().fill(PW);
  await page.getByRole('checkbox').last().check();
  await page.getByRole('button', { name: /register|create/i }).click();
  await page.waitForURL(/\/login/);
  await page.getByText(/emailed you a verification link/i).waitFor();
  check('ACC-02', 'login page mentions verification email after registering', true);
  await page.getByLabel(/^email/i).fill(email);
  await page.getByLabel(/^password/i).first().fill(PW);
  await page.getByRole('button', { name: /^log in/i }).click();
  await page.waitForURL(`${WEB}/`);
  await page.getByTestId('verify-banner').waitFor();
  check('ACC-02', 'unverified banner with resend shown', true);
  await page.getByRole('button', { name: /resend verification/i }).click();
  await page.getByText(/verification email sent/i).waitFor();
  check('ACC-02', 'resend works from the banner', true);
  const token = linkToken(await mailTo(email, /verify/i));
  await page.goto(`${WEB}/verify-email?token=${token}`);
  await page.getByText(/email verified/i).waitFor();
  check('ACC-02', 'verify-email page confirms the link', true);
  await page.goto(`${WEB}/`);
  check('ACC-02', 'banner gone once verified', (await page.getByTestId('verify-banner').count()) === 0);
  await page.goto(`${WEB}/verify-email?token=bad`);
  await page.getByRole('alert').first().waitFor();
  check('ACC-02', 'bad verification link shows an error', true);

  // BON-02: heart on hotel and public itinerary, favourites page
  await page.goto(`${WEB}/hotels/${hotelId}`);
  const heart = page.getByTestId(`fav-hotel-${hotelId}`);
  await heart.click();
  await page.waitForFunction((id) => document.querySelector(`[data-testid="fav-hotel-${id}"]`)?.getAttribute('aria-pressed') === 'true', hotelId);
  check('BON-02', 'hotel heart saves', true);
  await page.reload();
  await page.waitForFunction((id) => document.querySelector(`[data-testid="fav-hotel-${id}"]`)?.getAttribute('aria-pressed') === 'true', hotelId);
  check('BON-02', 'hotel heart state persists after reload', true);
  await page.goto(`${WEB}/itineraries/public/${tripId}`);
  await page.getByTestId(`fav-itinerary-${tripId}`).click();
  await page.waitForFunction((id) => document.querySelector(`[data-testid="fav-itinerary-${id}"]`)?.getAttribute('aria-pressed') === 'true', tripId);
  check('BON-02', 'public itinerary heart saves', true);
  await page.goto(`${WEB}/favourites`);
  check('BON-02', 'favourites page lists hotel and itinerary', (await page.getByText(hotelName).count()) === 1 && (await page.getByText(tripTitle).count()) === 1);
  await page.getByRole('listitem').filter({ hasText: hotelName }).getByRole('button', { name: /remove/i }).click();
  await page.getByText(hotelName).waitFor({ state: 'detached' });
  check('BON-02', 'remove from favourites page', true);
  const anon = await (await newCtx(browser)).newPage();
  await anon.goto(`${WEB}/hotels/${hotelId}`);
  await anon.getByTestId(`fav-hotel-${hotelId}`).click();
  await anon.waitForURL(/\/login\?next=/);
  check('BON-02', 'guest heart click sends to login', true);

  // ACC-07: forgot + reset through UI
  const anon2 = await (await newCtx(browser)).newPage();
  await anon2.goto(`${WEB}/login`);
  await anon2.getByRole('link', { name: /forgot password/i }).click();
  await anon2.waitForURL(/forgot-password/);
  await anon2.locator('#forgot-email').fill(email);
  await anon2.getByRole('button', { name: /send reset link/i }).click();
  await anon2.getByText(/reset link is on its way/i).waitFor();
  const rtoken = linkToken(await mailTo(email, /reset/i));
  check('ACC-07', 'forgot form sends email and shows neutral message', !!rtoken);
  await anon2.goto(`${WEB}/forgot-password`);
  await anon2.locator('#forgot-email').fill(`nobody${S}@ex.com`);
  await anon2.getByRole('button', { name: /send reset link/i }).click();
  await anon2.getByText(/reset link is on its way/i).waitFor();
  check('ACC-07', 'unknown email shows the same message', true);
  await anon2.goto(`${WEB}/reset-password?token=${rtoken}`);
  await anon2.getByLabel(/^new password/i).fill(NEW_PW);
  await anon2.getByLabel(/^confirm/i).fill(NEW_PW);
  await anon2.getByRole('button', { name: /set new password/i }).click();
  await anon2.getByText(/password updated/i).waitFor();
  check('ACC-07', 'reset password through the UI', true);
  await anon2.goto(`${WEB}/reset-password?token=${rtoken}`);
  await anon2.getByLabel(/^new password/i).fill(NEW_PW);
  await anon2.getByLabel(/^confirm/i).fill(NEW_PW);
  await anon2.getByRole('button', { name: /set new password/i }).click();
  await anon2.getByRole('alert').waitFor();
  check('ACC-07', 'used link is rejected', true);
  const re = await new Client().post('/auth/login', { email, password: NEW_PW });
  check('ACC-07', 'new password works, old one does not', re.status === 200 && (await new Client().post('/auth/login', { email, password: PW })).status === 401);

  // BON-01: admin analytics page
  mongo(`db.hotelBookings.insertMany([{ownerId:ObjectId(),reference:'UI${S}',status:'confirmed',total:12345,currency:'USD',hotelId:ObjectId('${hotelId}'),terms:{hotelName:'${hotelName}'},checkIn:'2030-01-01',checkOut:'2030-01-02',createdAt:new Date(),updatedAt:new Date()}])`);
  const actx = await newCtx(browser);
  const ap = await actx.newPage();
  await ap.goto(`${WEB}/login`);
  await ap.getByLabel(/^email/i).fill(env.ADMIN_EMAIL);
  await ap.getByLabel(/^password/i).first().fill(env.ADMIN_PASSWORD);
  await ap.getByRole('button', { name: /^log in/i }).click();
  await ap.waitForURL(/admin/);
  await ap.getByRole('link', { name: 'Analytics' }).click();
  await ap.waitForURL(/admin\/analytics/);
  await ap.getByRole('row', { name: new RegExp(hotelName) }).waitFor();
  const row = await ap.getByRole('row', { name: new RegExp(hotelName) }).textContent();
  check('BON-01', 'analytics page shows provider bookings and revenue', /1/.test(row) && /123\.45/.test(row), row);
  await ap.goto(`${WEB}/admin/analytics?from=2020-01-01&to=2020-01-02`);
  await ap.getByText(/no bookings in this period/i).waitFor();
  check('BON-01', 'period filter applies', true);
} catch (e) {
  check('UI', 'bonus UI flow ran to the end', false, e.message.split('\n')[0]);
  await browser.close();
  process.exit(1);
}
await browser.close();
process.exit(summary() ? 1 : 0);
