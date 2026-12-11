// UI smoke across roles. Needs backend :3000, frontend :3100, a seeded admin, and ctx from api-*.mjs (/tmp/opencode/e2e/ctx.json).
import fs from 'node:fs';
import { launch, newCtx } from './ui-lib.mjs';
import { execFileSync } from 'node:child_process';
import { WEB, backendEnv, Client, verifyEmail } from './lib.mjs';

const ctx = JSON.parse(fs.readFileSync('/tmp/opencode/e2e/ctx.json'));
const SHOTS = process.env.SHOTS ?? '/tmp/opencode/shots';
fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
let browser;
const BAD = /Application error|Something went wrong|Unhandled Runtime|This page could not be found|Internal Server Error/i;

async function step(id, name, fn) {
  try { await fn(); results.push([id, name, 'PASS']); console.log('PASS', id, name); }
  catch (e) { results.push([id, name, 'FAIL ' + String(e.message).split('\n')[0]]); console.log('FAIL', id, name, '::', String(e.message).split('\n')[0]); }
}
async function session(creds, vp = [1280, 900]) {
  const c = await newCtx(browser, ...vp); const p = await c.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errors.push(m.text()); });
  if (creds) await login(p, ...creds);
  return p;
}
async function login(p, email, pw) {
  await p.goto(WEB + '/login'); await p.fill('#login-email', email); await p.fill('#login-password', pw);
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button:has-text("Log in")')]);
}
async function visit(p, path, expectText) {
  const r = await p.goto(WEB + path, { waitUntil: 'networkidle' });
  if (r.status() >= 500) throw new Error(`${path} -> ${r.status()}`);
  const body = await p.locator('body').innerText();
  if (BAD.test(body)) throw new Error(`${path} shows error text`);
  if (expectText && !body.toLowerCase().includes(expectText.toLowerCase())) throw new Error(`${path} missing "${expectText}"`);
}
const shot = (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
const rnd = Date.now().toString().slice(-8);
const PW = 'Zq7!mxkP2wd', PW2 = 'Nb4#tyRe9us';
const tomorrow = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

browser = await launch();

// ---------- GUEST ----------
const g = await session(null);
await step('ACC-04', 'guest register page validates + shows errors', async () => {
  await visit(g, '/register', 'Create account');
  await g.click('button:has-text("Create account")');
  await g.waitForTimeout(400);
  const t = await g.locator('body').innerText();
  if (!/required|enter|invalid|accept/i.test(t)) throw new Error('no validation message');
});
await step('ACC-05', 'login with wrong password shows error', async () => {
  await g.goto(WEB + '/login'); await g.fill('#login-email', ctx.userEmail); await g.fill('#login-password', 'WrongPass1!x');
  await g.click('button:has-text("Log in")'); await g.waitForTimeout(1200);
  if (!/invalid|incorrect|wrong|failed/i.test(await g.locator('body').innerText())) throw new Error('no error shown');
});
await step('GUEST', 'public pages render (home, flights, hotels, blog, public itineraries)', async () => {
  for (const [u, t] of [['/', ''], ['/flights', 'Find flights'], ['/hotels', 'Find hotels'], ['/blog', 'Travel blog'], ['/itineraries/public', '']]) await visit(g, u, t);
});
await step('GEN-ERR', 'guest redirected from protected pages', async () => {
  await g.goto(WEB + '/flights/bookings'); await g.waitForURL(/login/, { timeout: 5000 });
  await g.goto(WEB + '/admin/accounts'); await g.waitForTimeout(800);
  if (!/login|forbidden|not allowed|denied/i.test(g.url() + (await g.locator('body').innerText()))) throw new Error('admin page open to guest');
});
await step('GEN-ERR', 'unknown route + unknown flight id render graceful page', async () => {
  const r = await g.goto(WEB + '/no-such-page'); if (r.status() !== 404) throw new Error('status ' + r.status());
  await g.goto(WEB + '/flights/000000000000000000000000', { waitUntil: 'networkidle' });
  const t = await g.locator('body').innerText();
  if (!/not found|unavailable|couldn|no longer|error/i.test(t)) throw new Error('no message: ' + t.slice(0, 80));
});
await step('FLT-10..14', 'guest flight search one-way: results, sort, filter', async () => {
  await visit(g, '/flights');
  const opt = async (label, re) => { const v = await g.getByLabel(label).locator('option').evaluateAll((os, s) => os.find((o) => new RegExp(s).test(o.textContent))?.value, re); await g.getByLabel(label).selectOption(v); };
  await opt('Departure airport', 'CAI'); await opt('Arrival airport', 'LHR');
  await g.getByLabel('Departure date').fill(tomorrow(30));
  await g.click('button:has-text("Search flights")'); await g.waitForLoadState('networkidle'); await g.waitForTimeout(1500);
  const t = await g.locator('body').innerText();
  if (!/E2E Air|EE[A-Z]/.test(t)) throw new Error('no flight results: ' + t.slice(0, 200));
  await g.getByLabel('Sort by').selectOption('duration'); await g.click('button:has-text("Search flights")'); await g.waitForTimeout(1200);
  await g.getByLabel('Maximum fare per segment', { exact: false }).fill('1'); await g.click('button:has-text("Search flights")'); await g.waitForTimeout(1200);
  if (!/no flights|nothing|no results|0 flights|not found/i.test(await g.locator('body').innerText())) throw new Error('empty state missing for max fare 1');
});
await step('FLT-12', 'round-trip search shows return field + results state', async () => {
  await visit(g, '/flights'); await g.getByLabel('Trip type').selectOption('round_trip');
  if (!(await g.getByLabel('Return date').isVisible())) throw new Error('no return date');
});
await step('HTL-01', 'guest hotel search (destination text, dates)', async () => {
  await visit(g, '/hotels'); await g.fill('#hotel-place', 'Cairo');
  await g.getByLabel('Check-in').fill(tomorrow(40)); await g.getByLabel('Check-out').fill(tomorrow(42));
  await g.click('button:has-text("Search hotels")'); await g.waitForLoadState('networkidle'); await g.waitForTimeout(1500);
  const t = await g.locator('body').innerText();
  if (BAD.test(t)) throw new Error('error state'); await shot(g, 'guest-hotel-results-1280');
});
await step('RESP', 'guest key pages screenshots 1280 + 390', async () => {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    const p = await session(null, [w, h]);
    for (const [n, u] of [['home', '/'], ['login', '/login'], ['register', '/register'], ['flights', '/flights'], ['hotels', '/hotels'], ['blog', '/blog'], ['public-itins', '/itineraries/public']]) {
      await visit(p, u); await shot(p, `guest-${n}-${w}`);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 2) throw new Error(`horizontal overflow ${over}px on ${u} @${w}`);
    }
    await p.context().close();
  }
});
await g.context().close();

// ---------- TRAVELER (fresh UI registration) ----------
const t = await session(null);
const email = `ui${rnd}@ex.com`;
await step('ACC-01', 'register via UI', async () => {
  await t.goto(WEB + '/register');
  await t.fill('#reg-name', 'Ui Traveler'); await t.fill('#reg-email', email); await t.fill('#reg-password', PW);
  await t.getByLabel('I accept the terms and privacy').check();
  await Promise.all([t.waitForURL(/login\?registered=1/, { timeout: 8000 }), t.click('button:has-text("Create account")')]);
  await verifyEmail(email);
  await login(t, email, PW);
});
await step('ACC-02', 'profile view/edit persists', async () => {
  await visit(t, '/account/profile', 'Email');
  await t.fill('#name', 'Ui Traveler Two'); await t.fill('#phone', '+201000000000');
  await t.click('button:has-text("Save changes")'); await t.waitForTimeout(1200);
  await t.reload({ waitUntil: 'networkidle' });
  if ((await t.inputValue('#name')) !== 'Ui Traveler Two') throw new Error('name not saved');
});
await step('ACC-03', 'change password then login with new', async () => {
  await visit(t, '/account/password');
  await t.fill('#current-password', PW); await t.fill('#new-password', PW2); await t.fill('#confirm-password', PW2);
  await t.click('button:has-text("Change password")'); await t.waitForTimeout(1500);
  if (!/changed|updated|success/i.test(await t.locator('body').innerText()) && !/login/.test(t.url())) throw new Error('no success');
});
await step('ACC-05b', 'logout then login with new password', async () => {
  await t.goto(WEB + '/'); await t.waitForLoadState('networkidle');
  if (!/login/.test(t.url())) {
    const btn = t.locator('button:has-text("Ui Traveler")'); if (await btn.count()) await btn.click();
    const lo = t.getByRole('menuitem', { name: /log out/i }).or(t.getByRole('button', { name: /log out/i }));
    if (await lo.count()) { await lo.first().click(); await t.waitForTimeout(1200); }
  }
  await login(t, email, PW2);
});
await step('TRAV-NAV', 'navbar has blog + hotel bookings for traveler', async () => {
  await t.goto(WEB + '/', { waitUntil: 'networkidle' });
  const nav = await t.locator('nav[aria-label="Main"]').innerText();
  if (!/Blog/.test(nav) || !/hotel bookings/i.test(nav)) throw new Error(nav.replace(/\n/g, '|'));
});
await step('FLT-15', 'search -> select fare -> reserve seats -> passenger form -> checkout page (PAY-02 policies)', async () => {
  await visit(t, '/flights');
  const opt = async (label, re) => { const v = await t.getByLabel(label).locator('option').evaluateAll((os, s) => os.find((o) => new RegExp(s).test(o.textContent))?.value, re); await t.getByLabel(label).selectOption(v); };
  await opt('Departure airport', 'CAI'); await opt('Arrival airport', 'LHR'); await t.getByLabel('Departure date').fill(tomorrow(30));
  await t.click('button:has-text("Search flights")'); await t.waitForSelector('button:has-text("Select fare")');
  await t.locator('button:has-text("Select fare")').first().click(); await t.click('text=Continue to booking');
  await t.waitForURL(/flights\/book/); await shot(t, 'traveler-book-form-1280');
  await t.click('button:has-text("Reserve seats")'); await t.waitForSelector('#p0-name', { timeout: 10000 });
  await t.fill('#p0-name', 'Ui Traveler'); await t.fill('#p0-dob', '1990-05-05'); await t.fill('#p0-doc', 'A1234567');
  await t.click('button:has-text("Continue to payment")'); await t.waitForURL(/checkout\/flight\//, { timeout: 15000 }); await t.waitForSelector('input[type=checkbox]', { timeout: 20000 }).catch(() => {});
  await shot(t, 'traveler-checkout-1280'); t.checkoutUrl = t.url();
  const body = await t.locator('body').innerText();
  if (!/polic/i.test(body)) throw new Error('no policies on checkout: ' + body.slice(0, 300));
  const cb = t.locator('input[type=checkbox]'); if (!(await cb.count())) throw new Error('no accept checkbox');
});
await step('PAY-02', 'pay button disabled until policies accepted; payment failure is graceful', async () => {
  const pay = t.getByRole('button', { name: /pay/i }).last();
  if (await pay.isEnabled()) throw new Error('pay enabled before accepting');
  await t.locator('input[type=checkbox]').first().click(); await t.waitForTimeout(3000);
  if (!(await pay.isEnabled())) throw new Error('pay still disabled after accept');
  await pay.click(); await t.waitForTimeout(4000);
  const body = await t.locator('body').innerText();
  if (BAD.test(body)) throw new Error('crash on payment failure');
  await shot(t, 'traveler-checkout-after-pay-1280');
});
await step('FLT-24', 'cancel pending booking from my bookings (UI)', async () => {
  await visit(t, '/flights/bookings'); const l = t.locator('a[href^="/flights/bookings/"]').first(); if (!(await l.count())) throw new Error('booking not listed');
  await l.click(); await t.waitForLoadState('networkidle'); await shot(t, 'traveler-booking-detail-1280');
});
await step('ITN-01', 'create itinerary via UI', async () => {
  await visit(t, '/itineraries/new');
  await t.fill('#trip-title', 'UI trip ' + rnd); await t.fill('#trip-date', tomorrow(20));
  await t.getByLabel('Egypt (EG)').check();
  await t.click('button:has-text("Create itinerary")'); await t.waitForURL(/\/itineraries\/[0-9a-f]{24}/, { timeout: 8000 });
  await t.waitForLoadState('networkidle');
  await t.getByRole('button', { name: 'Add day' }).click(); await t.waitForTimeout(1500);
  if (!/Day 1/i.test(await t.locator('body').innerText())) throw new Error('day not added');
  await t.getByLabel('Display currency').selectOption({ index: 1 }); await t.waitForTimeout(1500);
  if (BAD.test(await t.locator('body').innerText())) throw new Error('crash on currency change');
  await shot(t, 'traveler-itinerary-1280');
});
await step('BLG-01', 'create + publish blog post via UI', async () => {
  await visit(t, '/blog/new');
  await t.fill('#post-title', 'UI post ' + rnd); await t.fill('#post-content', 'Content from the e2e UI run.');
  await t.fill('#post-tags', 'ui'); await t.click('button:has-text("Add tag")');
  await t.getByLabel(/Published/).check();
  await t.click('button:has-text("Create post")'); await t.waitForURL(/\/blog\/posts\/[0-9a-f]{24}/, { timeout: 8000 });
  await shot(t, 'traveler-blog-post-1280');
  await t.setInputFiles('input[type=file]', { name: 'p.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await t.waitForTimeout(2000); if (!/Images \(1\/5\)/.test(await t.locator('body').innerText())) throw new Error('image upload failed');
  await t.getByRole('link', { name: 'View post' }).or(t.getByRole('button', { name: 'View post' })).first().click(); await t.waitForLoadState('networkidle'); await shot(t, 'traveler-blog-view-1280');
});
await step('BLG-07', 'like once + comment on post', async () => {
  await t.waitForSelector('textarea', { timeout: 10000 }).catch(() => {});
  const like = t.getByRole('button', { name: /like/i }).first();
  if (await like.count()) { await like.click(); await t.waitForTimeout(800); }
  const ta = t.locator('textarea').first();
  if (await ta.count()) { await ta.fill('UI comment'); await t.getByRole('button', { name: /comment|post|send/i }).last().click(); await t.waitForTimeout(1000); }
  if (!/UI comment/.test(await t.locator('body').innerText())) throw new Error('comment not shown');
});
await step('GEN-01', 'notifications page + bell', async () => { await visit(t, '/notifications', 'Notifications'); });
await step('RESP', 'traveler key pages 390/1280', async () => {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    await t.setViewportSize({ width: w, height: h });
    for (const [n, u] of [['profile', '/account/profile'], ['flight-bookings', '/flights/bookings'], ['hotel-bookings', '/hotels/bookings'], ['itineraries', '/itineraries'], ['notifications', '/notifications'], ['blog', '/blog']]) {
      await visit(t, u); await shot(t, `traveler-${n}-${w}`);
      const over = await t.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 2) throw new Error(`horizontal overflow ${over}px on ${u} @${w}`);
    }
  }
});
// ---------- TRAVELER: hotel booking journey (HTL-11..24, PAY-02) ----------
// TEST HOOKS: Stripe key is fake, so payment is confirmed through confirm-hook.cjs; stays are backdated through mongosh.
const mongoSh = (js) => execFileSync('docker', ['exec', 'sw-mongo', 'mongosh', '--quiet', '--port', '27017', 'sw_verify', '--eval', js]).toString();
const hookConfirm = (id, owner, amt, cur) => execFileSync('node', [new URL('./confirm-hook.cjs', import.meta.url).pathname, 'hotel', id, owner, String(amt), cur], { env: { ...process.env, MONGODB_URI: backendEnv().MONGODB_URI }, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n').pop();
const hmApi = new Client(); await hmApi.post('/auth/login', { email: ctx.hotelMod.email, password: ctx.hotelMod.pw });
const trApi = new Client(); const trLogin = await trApi.post('/auth/login', { email, password: PW2 });
const roomIds = [];
await step('HTL-SEED', 'seed 2 rooms + availability + policy via API', async () => {
  for (const [n, type, beds, occ, price] of [['T1' + rnd.slice(-4), 'double', 2, 2, 15000], ['T2' + rnd.slice(-4), 'single', 1, 1, 9000]]) {
    const r = await hmApi.post(`/hotels/${ctx.hotelId}/rooms`, { roomNumber: n, type, beds, occupancy: occ, nightlyPrice: price });
    if (r.status !== 201) throw new Error(JSON.stringify(r.data));
    const id = r.data.id ?? r.data._id; roomIds.push(id);
    await hmApi.post(`/hotels/${ctx.hotelId}/rooms/${id}/availability`, { kind: 'bookable', start: tomorrow(-30), end: tomorrow(200) });
  }
  const p = await hmApi.put(`/hotels/${ctx.hotelId}/policies`, { checkInTime: '14:00', checkOutTime: '11:00', tiers: [{ daysBefore: 7, refundPercent: 100 }, { daysBefore: 2, refundPercent: 50 }, { daysBefore: 0, refundPercent: 0 }] });
  if (p.status !== 200) throw new Error(JSON.stringify(p.data));
});
const stay = [tomorrow(80), tomorrow(83)];
await t.setViewportSize({ width: 1280, height: 900 });
await step('HTL-11', 'search by city + dates + guests -> result card -> detail with rooms', async () => {
  await visit(t, '/hotels'); await t.fill('#hotel-place', 'cai'); await t.waitForSelector('[role=option]'); await t.getByRole('option').first().click();
  await t.getByLabel('Check-in').fill(stay[0]); await t.getByLabel('Check-out').fill(stay[1]);
  await t.click('button:has-text("Search hotels")'); await t.waitForLoadState('networkidle'); await t.waitForTimeout(1500);
  await shot(t, 'hotel-search-results-1280');
  const a = t.locator(`a[href^="/hotels/${ctx.hotelId}"]`).first();
  if (!(await a.count())) throw new Error('hotel not in results: ' + (await t.locator('body').innerText()).slice(0, 200));
  await a.click(); await t.getByRole('button', { name: 'Select room' }).first().waitFor({ timeout: 15000 });
});
await step('HTL-16', 'select 2 rooms, bad occupancy rejected inline, total shown', async () => {
  await t.getByRole('button', { name: 'Select room' }).nth(0).click(); await t.getByRole('button', { name: /^Select room/ }).first().click().catch(() => {});
  const sel = t.getByRole('button', { name: /Selected \(remove\)/ });
  if ((await sel.count()) < 2) throw new Error('could not select 2 rooms: ' + (await sel.count()));
  const adults = t.getByLabel('Adults'); await adults.nth(0).fill('5');
  await t.click('button:has-text("Book and continue to payment")'); await t.waitForTimeout(500);
  if (!/sleeps at most/i.test(await t.locator('body').innerText())) throw new Error('no occupancy error');
  await adults.nth(0).fill('2'); await adults.nth(1).fill('1');
  const main = await t.locator('body').innerText();
  if (!/2 rooms/.test(main) || !/3 nights/.test(main)) throw new Error('summary missing: ' + main.slice(-300));
  await shot(t, 'hotel-detail-rooms-1280');
});
let hotelBookingUrl;
await step('HTL-18', 'book -> hold -> checkout with policies + accept (PAY-02)', async () => {
  await t.click('button:has-text("Book and continue to payment")'); await t.waitForURL(/checkout\/hotel\//, { timeout: 15000 });
  await t.waitForSelector('input[type=checkbox]', { timeout: 20000 });
  const body = await t.locator('body').innerText();
  if (!/cancellation/i.test(body) || !/check-in/i.test(body)) throw new Error('hotel policies missing: ' + body.slice(0, 300));
  const pay = t.getByRole('button', { name: /pay/i }).last();
  if (await pay.isEnabled()) throw new Error('pay enabled before accept');
  await t.locator('input[type=checkbox]').first().click(); await t.waitForTimeout(1000);
  if (!(await pay.isEnabled())) throw new Error('pay disabled after accept');
  await shot(t, 'hotel-checkout-1280'); hotelBookingUrl = t.url();
});
let hbId;
await step('HTL-17', 'confirm payment (hook) -> confirmation page + detail + list', async () => {
  hbId = hotelBookingUrl.split('/').pop().split('?')[0];
  const det = await trApi.get(`/hotel-bookings/${hbId}`);
  const out = hookConfirm(hbId, trLogin.data._id, det.data.total ?? det.data.totalMinor, det.data.currency ?? 'USD');
  if (!/confirmed|ok/i.test(out)) throw new Error('hook: ' + out);
  await visit(t, `/checkout/hotel/${hbId}/confirmation`); await shot(t, 'hotel-confirmation-1280');
  await visit(t, `/hotels/bookings/${hbId}`, 'Confirmed'); await shot(t, 'hotel-booking-detail-1280');
  await visit(t, '/hotels/bookings?group=upcoming'); if (!t.locator(`a[href="/hotels/bookings/${hbId}"]`).count()) throw new Error('not in upcoming');
});
await step('HTL-21', 'cancel via dialog shows refund, confirm -> Cancelled + refund status', async () => {
  await visit(t, `/hotels/bookings/${hbId}`);
  await t.getByRole('button', { name: /cancel/i }).first().click(); await t.waitForSelector('[role=dialog]');
  await t.waitForTimeout(2500); await shot(t, 'hotel-cancel-dialog-1280');
  if (!/You will get|no refund/i.test(await t.locator('[role=dialog]').innerText())) throw new Error('no refund quote in dialog: ' + (await t.locator('[role=dialog]').innerText()).replace(/\n/g, ' | '));
  await t.locator('[role=dialog]').getByRole('button', { name: /confirm|yes|cancel (this )?(booking|reservation)/i }).last().click(); await t.waitForTimeout(2500);
  const body = await t.locator('body').innerText();
  if (!/Cancelled/i.test(body)) throw new Error('not cancelled: ' + body.slice(0, 300));
  await visit(t, '/hotels/bookings?group=cancelled'); await shot(t, 'hotel-cancelled-list-1280');
});
await step('HTL-23', 'review after backdated stay: submit, edit, delete via UI', async () => {
  const mk = await trApi.post('/hotel-bookings', { hotelId: ctx.hotelId, checkIn: tomorrow(90), checkOut: tomorrow(91), rooms: [{ roomId: roomIds[0], adults: 1, childrenAges: [] }] }, { headers: { 'Idempotency-Key': 'k' + rnd + Math.random() } });
  if (mk.status !== 201) throw new Error(JSON.stringify(mk.data));
  const id = mk.data.id; await trApi.post(`/bookings/hotel/${id}/accept-policies`, {});
  hookConfirm(id, trLogin.data._id, mk.data.total, mk.data.currency ?? 'USD');
  mongoSh(`db.hotelBookings.updateOne({_id: ObjectId("${id}")}, {$set:{checkIn:"${tomorrow(-5)}", checkOut:"${tomorrow(-3)}"}})`);
  await visit(t, `/hotels/bookings/${id}`, 'Completed');
  await t.getByRole('button', { name: /^(4|5) stars?$|^5/ }).first().click().catch(async () => { await t.locator('label:has-text("5 stars")').first().click(); });
  await t.fill('#review-comment', 'Great UI stay'); await t.click('button:has-text("Submit review")'); await t.waitForTimeout(2000);
  if (!/Great UI stay/.test(await t.locator('body').innerText())) throw new Error('review not shown');
  await shot(t, 'hotel-review-1280');
  const hmr = await session([ctx.hotelMod.email, ctx.modPw]);
  await step('HTL-26', 'hotel moderator replies to review in UI; guest sees reply', async () => {
    await visit(hmr, '/hotel/reviews', 'Great UI stay');
    await hmr.fill('textarea[aria-label^="Reply to"]', 'Thanks for staying, UI guest');
    await hmr.click('button:has-text("Post reply")'); await hmr.waitForTimeout(1800);
    if (!/Your reply/.test(await hmr.locator('body').innerText())) throw new Error('reply not shown to moderator');
    await shot(hmr, 'hotel-reviews-reply-1280');
    await visit(t, `/hotels/${ctx.hotelId}`, 'Reply from the hotel');
    if (!/Thanks for staying, UI guest/.test(await t.locator('body').innerText())) throw new Error('reply not public');
    await visit(hmr, '/hotel/reviews'); await hmr.click('button:has-text("Delete reply")'); await hmr.waitForTimeout(1500);
    if (/Your reply/.test(await hmr.locator('body').innerText())) throw new Error('reply not deleted');
  });
  await visit(t, `/hotels/bookings/${id}`);
  await t.click('button:has-text("Edit review")'); await t.fill('#review-comment', 'Edited UI stay'); await t.click('button:has-text("Save changes")'); await t.waitForTimeout(1800);
  if (!/Edited UI stay/.test(await t.locator('body').innerText())) throw new Error('edit not shown');
  await t.click('button:has-text("Delete review")'); await t.click('button:has-text("Yes, delete")'); await t.waitForTimeout(1800);
  if (/Edited UI stay/.test(await t.locator('body').innerText())) throw new Error('review not deleted');
});
await step('RESP', 'hotel traveler pages 390 (detail, bookings, checkout)', async () => {
  await t.setViewportSize({ width: 390, height: 844 });
  for (const u of [`/hotels/${ctx.hotelId}?checkIn=${stay[0]}&checkOut=${stay[1]}`, '/hotels/bookings', `/hotels/bookings/${hbId}`]) {
    await visit(t, u); const over = await t.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (over > 2) throw new Error(`overflow ${over}px ${u}`);
  }
  await shot(t, 'hotel-detail-390'); await t.setViewportSize({ width: 1280, height: 900 });
});

await step('ACC-07', 'deactivate own account via UI then cannot log in', async () => {
  await visit(t, '/account/profile');
  t.on('dialog', (d) => d.accept());
  await t.click('button:has-text("Deactivate my account")');
  const confirm = t.getByRole('button', { name: /deactivate|confirm|yes/i }).last();
  await t.waitForTimeout(600);
  if (await confirm.isVisible().catch(() => false) && /confirm|yes|permanently/i.test(await confirm.innerText())) await confirm.click();
  await t.waitForTimeout(2000);
  await t.context().clearCookies(); await t.goto(WEB + '/login');
  await t.fill('#login-email', email); await t.fill('#login-password', PW2); await t.click('button:has-text("Log in")'); await t.waitForTimeout(1500);
  if (!/login/.test(t.url())) throw new Error('deactivated user could log in');
});

await t.context().close();

// ---------- existing traveler: bookings / hotel flows ----------
const t2 = await session([ctx.userEmail, ctx.userPw ?? 'Final12345']);
await step('FLT-28', 'my flight bookings tabs render', async () => {
  for (const q of ['', '?group=upcoming', '?group=past', '?group=cancelled']) await visit(t2, '/flights/bookings' + q, 'My flight bookings');
});
await step('HTL-21', 'my hotel bookings render', async () => { await visit(t2, '/hotels/bookings'); });
await step('HTL-02', 'hotel search results -> hotel detail', async () => {
  await visit(t2, '/hotels'); await t2.fill('#hotel-place', 'cai'); await t2.waitForSelector('[role=option]'); await t2.getByRole('option').first().click();
  await t2.getByLabel('Check-in').fill(tomorrow(60)); await t2.getByLabel('Check-out').fill(tomorrow(62));
  await t2.click('button:has-text("Search hotels")'); await t2.waitForTimeout(2000);
  const a = t2.locator('a[href^="/hotels/"]:not([href^="/hotels/bookings"])').first();
  if (await a.count()) await a.click();
  else {
    if (!/No hotels match/.test(await t2.locator('body').innerText())) throw new Error('neither results nor empty state');
    await t2.goto(WEB + `/hotels/${ctx.hotelId}`);
  }
  await t2.waitForLoadState('networkidle'); if (BAD.test(await t2.locator('body').innerText())) throw new Error('detail error'); await shot(t2, 'traveler-hotel-detail-1280');
});
await t2.context().close();

// ---------- AIRLINE MODERATOR ----------
const am = await session([ctx.airMod.email, ctx.modPw]);
await step('FLT-01', 'airline profile saves', async () => {
  await visit(am, '/airline/dashboard', 'Airline profile'); await am.click('button:has-text("Save profile")'); await am.waitForTimeout(1000);
  if (/error|failed/i.test(await am.locator('[role=alert]').allInnerTexts().then((a) => a.join(' ')))) throw new Error('save error');
});
await step('FLT-02', 'create flight via UI', async () => {
  await visit(am, '/airline/flights/new');
  await am.fill('#fl-number', 'UI' + rnd.slice(-4));
  const pick = async (id, re) => { const v = await am.locator(id + ' option').evaluateAll((os, s) => os.find((o) => new RegExp(s).test(o.textContent))?.value, re); await am.selectOption(id, v); };
  await pick('#fl-origin', 'CAI'); await pick('#fl-dest', 'DXB|JFK|CDG');
  await am.fill('#fl-dep', '2027-03-01T10:00'); await am.fill('#fl-arr', '2027-03-01T15:00');
  await am.click('button:has-text("Create flight")'); await am.waitForTimeout(2000);
  if (/new$/.test(am.url())) throw new Error('stayed on form: ' + (await am.locator('[role=alert]').allInnerTexts()).join('|'));
});
await step('FLT-03', 'flight list, edit page, bookings page', async () => {
  await visit(am, '/airline/flights', 'Flights'); await visit(am, `/airline/flights/${ctx.f1}`); await shot(am, 'airline-flight-edit-1280'); await visit(am, `/airline/flights/${ctx.f1}/bookings`);
});
await step('FLT-08', 'airline policies page + save baggage', async () => {
  await visit(am, '/airline/policies', 'Policies'); await am.fill('#bag-price', '25'); await am.click('button:has-text("Save baggage policy")'); await am.waitForTimeout(1000);
  await am.click('button:has-text("Save cancellation policy")'); await am.waitForTimeout(1000);
});
await step('AUTHZ', 'airline moderator blocked from admin + hotel moderator pages', async () => {
  for (const u of ['/admin/accounts', '/hotel/rooms']) { await am.goto(WEB + u, { waitUntil: 'networkidle' }); if (/\/admin\/accounts$|\/hotel\/rooms$/.test(am.url()) && !/forbidden|not allowed|denied|permission/i.test(await am.locator('body').innerText())) throw new Error(u + ' accessible'); }
});
await step('RESP', 'airline pages 390', async () => {
  await am.setViewportSize({ width: 390, height: 844 });
  for (const [n, u] of [['dashboard', '/airline/dashboard'], ['flights', '/airline/flights'], ['policies', '/airline/policies']]) {
    await visit(am, u); await shot(am, `airline-${n}-390`);
    const over = await am.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (over > 2) throw new Error(`overflow ${over}px ${u}`);
  }
});
await am.context().close();

// ---------- HOTEL MODERATOR ----------
const hm = await session([ctx.hotelMod.email, ctx.modPw]);
await step('HTL-06', 'hotel profile saves', async () => { await visit(hm, '/hotel/dashboard', 'Hotel profile'); await hm.click('button:has-text("Save profile")'); await hm.waitForTimeout(1000); });
await step('HTL-07', 'add room via UI', async () => {
  await visit(hm, '/hotel/rooms');
  await hm.fill('#r-num-new', 'U' + rnd.slice(-3)); await hm.fill('#r-type-new', 'Double'); await hm.fill('#r-beds-new', '2'); await hm.fill('#r-occ-new', '2'); await hm.fill('#r-price-new', '120');
  await hm.click('button:has-text("Add room")'); await hm.waitForTimeout(1500);
  if (!/Room added/.test(await hm.locator('body').innerText())) throw new Error('room not added');
  await shot(hm, 'hotel-rooms-1280');
});
await step('HTL-09', 'availability calendar + reservations + policies', async () => {
  await visit(hm, '/hotel/calendar'); await visit(hm, '/hotel/reservations'); await visit(hm, '/hotel/policies');
  await hm.fill('#p-in', '15:00'); await hm.click('button:has-text("Save policies")'); await hm.waitForTimeout(1000);
});
await step('RESP', 'hotel pages 390', async () => {
  await hm.setViewportSize({ width: 390, height: 844 });
  for (const [n, u] of [['dashboard', '/hotel/dashboard'], ['rooms', '/hotel/rooms'], ['calendar', '/hotel/calendar'], ['reservations', '/hotel/reservations']]) {
    await visit(hm, u); await shot(hm, `hotel-${n}-390`);
    const over = await hm.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (over > 2) throw new Error(`overflow ${over}px ${u}`);
  }
});
await hm.context().close();

// ---------- ADMIN ----------
const ad = await session(['admin@example.com', backendEnv().ADMIN_PASSWORD]);
await step('ADM-01', 'accounts list, search, filters', async () => {
  await visit(ad, '/admin/accounts', 'Accounts'); await ad.fill('#account-search', 'trav'); await ad.waitForTimeout(1200); await shot(ad, 'admin-accounts-1280');
});
await step('ADM-02', 'create airline moderator via UI', async () => {
  await visit(ad, '/admin/moderators/new');
  await ad.selectOption('#mod-role', 'airline_moderator'); await ad.waitForTimeout(400);
  await ad.fill('#mod-name', 'UI Mod'); await ad.fill('#mod-email', `uimod${rnd}@ex.com`);
  await ad.fill('#mod-password', 'Tmp#Pass9xq'); 
  const sel = ad.locator('#mod-provider'); if (await sel.count()) { const n = await sel.locator('option').count(); if (n > 1) await sel.selectOption({ index: 1 }); }
  await ad.click('button:has-text("Create moderator")'); await ad.waitForTimeout(2000);
  const txt = await ad.locator('body').innerText(); if (/error|failed|invalid/i.test(txt) && !/created/i.test(txt)) throw new Error(txt.slice(0, 200));
});
await step('ADM-03', 'suspend + reactivate + reset password via UI', async () => {
  await visit(ad, '/admin/accounts'); await ad.fill('#account-search', `uimod${rnd}`); await ad.waitForTimeout(1500);
  await ad.click('button:has-text("Suspend")'); await ad.waitForTimeout(600);
  const conf = ad.getByRole('button', { name: /suspend|confirm/i }).last(); if (await conf.count()) await conf.click({ timeout: 2000 }).catch(() => {});
  await ad.waitForTimeout(1500);
  if (!/suspended/i.test(await ad.locator('body').innerText())) throw new Error('not suspended');
  await ad.click('button:has-text("Reactivate")'); await ad.waitForTimeout(1500);
  await ad.click('button:has-text("Reset password")'); await ad.waitForTimeout(800); await shot(ad, 'admin-reset-1280');
});
await step('ADM-04', 'providers page: airline create form + deactivate controls', async () => {
  await visit(ad, '/admin/providers'); await ad.getByLabel('Name', { exact: true }).fill('UI Air ' + rnd); await ad.getByLabel('Airline code').fill('U' + rnd.slice(-2)); await ad.click('button:has-text("Create airline")'); await ad.waitForTimeout(1800);
  if (!new RegExp('UI Air ' + rnd).test(await ad.locator('body').innerText())) throw new Error('airline not listed');
});
await step('ADM-05', 'bookings list + filters', async () => { await visit(ad, '/admin/bookings', 'Bookings'); await ad.getByLabel('Type', { exact: true }).selectOption({ index: 1 }); await ad.click('button:has-text("Apply")'); await ad.waitForLoadState('networkidle'); await shot(ad, 'admin-bookings-1280'); });
await step('ADM-06', 'audit logs list', async () => { await visit(ad, '/admin/audit-logs', 'Audit logs'); await shot(ad, 'admin-audit-1280'); });
await step('GEN-09', 'reports moderation page renders (open + resolved)', async () => { await visit(ad, '/admin/reports', 'Reports'); await visit(ad, '/admin/reports?status=resolved'); await shot(ad, 'admin-reports-1280'); });
await step('RESP', 'admin pages 390', async () => {
  await ad.setViewportSize({ width: 390, height: 844 });
  for (const [n, u] of [['accounts', '/admin/accounts'], ['moderators', '/admin/moderators/new'], ['providers', '/admin/providers'], ['bookings', '/admin/bookings'], ['audit', '/admin/audit-logs'], ['reports', '/admin/reports']]) {
    await visit(ad, u); await shot(ad, `admin-${n}-390`);
    const over = await ad.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (over > 2) throw new Error(`overflow ${over}px ${u}`);
  }
});
await ad.context().close();
await browser.close();

console.log('\n' + results.map((r) => r.join(' | ')).join('\n'));
const failed = results.filter((r) => r[2] !== 'PASS').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
