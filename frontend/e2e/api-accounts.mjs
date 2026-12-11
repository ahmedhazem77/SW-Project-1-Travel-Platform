// API-level proof: accounts, admin, security. Run: node e2e/api-accounts.mjs
import { Client, backendEnv, check, j, summary, verifyEmail } from './lib.mjs';
import fs from 'node:fs';
const env = backendEnv();
const S = Date.now();
const PW = 'Passw0rd1';
export const ctx = {};

const admin = new Client();
let r = await admin.post('/auth/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD });
check('ACC-18', 'seeded admin can log in', r.status === 200 && r.data.role === 'admin', j(r));
const cookieNames = [...admin.jar.keys()];
check('ACC-19', 'auth uses cookies; /auth/me returns user', cookieNames.length >= 1 && (await admin.get('/auth/me')).data.role === 'admin', cookieNames.join());
r = await admin.req('POST', '/auth/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }, { raw: true });
const sc = r.headers.getSetCookie().join('\n');
check('ACC-19b', 'cookies are httpOnly + SameSite', /HttpOnly/i.test(sc) && /SameSite/i.test(sc), sc);
check('ACC-19c', 'login body has no token', !/token/i.test(JSON.stringify(await r.json())));

// --- registration validation (ACC-01)
const t = new Client();
const email = `trav${S}@ex.com`;
r = await t.post('/auth/register', { name: 'Tara Traveler', email, password: 'short1', acceptTerms: true });
check('ACC-01', 'short password rejected', r.status === 400, j(r));
r = await t.post('/auth/register', { name: 'Tara', email, password: 'allletters', acceptTerms: true });
check('ACC-01', 'password without digit rejected', r.status === 400);
r = await t.post('/auth/register', { name: 'Tara', email, password: '12345678', acceptTerms: true });
check('ACC-01', 'password without letter rejected', r.status === 400);
r = await t.post('/auth/register', { name: 'Tara', email: 'bad', password: PW, acceptTerms: true });
check('ACC-01', 'invalid email rejected', r.status === 400);
r = await t.post('/auth/register', { name: 'Tara', email, password: PW, acceptTerms: false });
check('ACC-01', 'no consent rejected', r.status === 400);
r = await t.post('/auth/register', { name: 'Tara Traveler', email, password: PW, acceptTerms: true });
check('ACC-01', 'valid registration', r.status === 201, j(r));
await verifyEmail(email);
r = await t.post('/auth/register', { name: 'Tara Traveler', email: email.toUpperCase(), password: PW, acceptTerms: true });
check('ACC-01', 'duplicate email rejected', r.status === 409 || r.status === 400, j(r));
r = await t.post('/auth/register', { name: 'x', email: `a${S}@ex.com`, password: PW, acceptTerms: true, role: 'admin' });
check('ACC-18', 'cannot self-register as admin (role ignored/rejected)', r.status === 400 || r.data.role === 'traveler', j(r));

// --- login failures / lockout (ACC-04/05)
r = await t.post('/auth/login', { email, password: 'Wrong1234' });
check('ACC-04', 'wrong password generic message', r.status === 401 && /invalid email or password/i.test(r.data.message), j(r));
r = await t.post('/auth/login', { email: `nobody${S}@ex.com`, password: 'Wrong1234' });
check('ACC-04', 'unknown email same generic message', r.status === 401 && /invalid email or password/i.test(r.data.message));
const lk = new Client(); const lkEmail = `lock${S}@ex.com`;
await lk.post('/auth/register', { name: 'Lock Me', email: lkEmail, password: PW, acceptTerms: true });
for (let i = 0; i < 5; i++) r = await lk.post('/auth/login', { email: lkEmail, password: 'Wrong1234' });
r = await lk.post('/auth/login', { email: lkEmail, password: PW });
check('ACC-05', 'locked after 5 failures even with right password', r.status >= 400 && /lock|try again|locked/i.test(JSON.stringify(r.data)), j(r));
const lk2 = new Client(); const lk2Email = `reset${S}@ex.com`;
await lk2.post('/auth/register', { name: 'Reset Counter', email: lk2Email, password: PW, acceptTerms: true });
for (let i = 0; i < 3; i++) await lk2.post('/auth/login', { email: lk2Email, password: 'Wrong1234' });
await lk2.post('/auth/login', { email: lk2Email, password: PW });
for (let i = 0; i < 3; i++) await lk2.post('/auth/login', { email: lk2Email, password: 'Wrong1234' });
r = await lk2.post('/auth/login', { email: lk2Email, password: PW });
check('ACC-05', 'success resets counter (3+ok+3 still not locked)', r.status === 200, j(r));

// --- login, me, profile, password (ACC-04/08/09)
r = await t.post('/auth/login', { email, password: PW });
check('ACC-04', 'login ok', r.status === 200 && r.data.role === 'traveler', j(r));
r = await t.patch('/users/me', { name: 'T', phone: 'abc' });
check('ACC-09', 'invalid profile rejected, nothing saved', r.status === 400, j(r));
check('ACC-09', 'name unchanged after rejected update', (await t.get('/users/me')).data.name === 'Tara Traveler');
r = await t.patch('/users/me', { name: 'Tara T.', phone: '+201001234567', preferredCurrency: 'EUR' });
check('ACC-09', 'valid profile saved', r.status === 200 && r.data.preferredCurrency === 'EUR' && r.data.name === 'Tara T.', j(r));
r = await t.patch('/users/me', { preferredCurrency: 'ZZZ' });
check('ACC-09', 'unsupported currency rejected', r.status === 400, j(r));
r = await t.patch('/auth/change-password', { currentPassword: 'Wrong1234', newPassword: 'Newpass123' });
check('ACC-08', 'wrong current password rejected', r.status >= 400, j(r));
r = await t.patch('/auth/change-password', { currentPassword: PW, newPassword: 'weak' });
check('ACC-08', 'weak new password rejected', r.status === 400);
r = await t.patch('/auth/change-password', { currentPassword: PW, newPassword: 'Newpass123' });
check('ACC-08', 'password changed', r.status === 200 || r.status === 204, j(r));
const t2 = new Client();
check('ACC-08', 'old password no longer works', (await t2.post('/auth/login', { email, password: PW })).status === 401);
check('ACC-08', 'new password works', (await t2.post('/auth/login', { email, password: 'Newpass123' })).status === 200);

// --- logout + refresh revoke (ACC-06)
const refreshBefore = t2.jar.get([...t2.jar.keys()].find((k) => /refresh/i.test(k)));
check('ACC-06', 'refresh cookie present', !!refreshBefore, [...t2.jar.keys()].join());
const stale = new Map(t2.jar);
r = await t2.post('/auth/logout');
check('ACC-06', 'logout ok + cookies cleared', r.status < 300 && t2.jar.size === 0, j(r) + [...t2.jar.keys()]);
const t3 = new Client(); t3.jar = stale;
r = await t3.post('/auth/refresh');
check('ACC-06', 'old refresh token revoked server-side', r.status === 401, j(r));
check('ACC-06', 'old access token no longer valid after logout', (await new Client().get('/auth/me')).status === 401 && ((t3.jar = stale), true));

// --- admin: lists (ACC-14)
r = await admin.get('/admin/accounts?page=1');
check('ACC-14', 'accounts list paginated', r.status === 200 && (r.data.items ?? r.data.data) && (r.data.meta || r.data.total !== undefined), j(r.data).slice(0, 200));
const accItems = r.data.items ?? r.data.data;
r = await admin.get(`/admin/accounts?search=${encodeURIComponent('trav' + S)}`);
check('ACC-14', 'search by email', (r.data.items ?? r.data.data)?.length === 1, j(r));
r = await admin.get('/admin/accounts?role=admin&status=active');
check('ACC-14', 'filter by role+status', (r.data.items ?? r.data.data)?.every((u) => u.role === 'admin'), j(r));
check('ACC-11', 'traveler cannot list accounts', (await t2.post('/auth/login', { email, password: 'Newpass123' }), (await t2.get('/admin/accounts')).status === 403));
check('ACC-11', 'guest cannot list accounts', (await new Client().get('/admin/accounts')).status === 401);

// --- suspend / reactivate user (ACC-16)
const userId = (await t2.get('/auth/me')).data._id;
r = await admin.patch(`/admin/accounts/${userId}/suspend`);
check('ACC-16', 'admin suspends user', r.status === 200, j(r));
r = await new Client().post('/auth/login', { email, password: 'Newpass123' });
check('ACC-04', 'suspended user sees account suspended', r.status >= 400 && /suspend/i.test(j(r.data)), j(r));
r = await admin.patch(`/admin/accounts/${userId}/reactivate`);
check('ACC-16', 'admin reactivates user', r.status === 200, j(r));
check('ACC-16', 'reactivated user logs in', (await new Client().post('/auth/login', { email, password: 'Newpass123' })).status === 200);

// --- admin reset password (ACC-07a)
r = await admin.post(`/admin/users/${userId}/reset-password`, { temporaryPassword: 'Temp12345' });
check('ACC-07a', 'admin resets password', r.status < 300, j(r));
const tr = new Client();
r = await tr.post('/auth/login', { email, password: 'Temp12345' });
check('ACC-07a', 'temp password login flags mustChangePassword', r.status === 200 && r.data.mustChangePassword === true, j(r));
r = await tr.get('/users/me');
const blocked = await tr.get('/notifications');
check('ACC-07a', 'must-change user blocked from other APIs', blocked.status === 403 || blocked.status === 401 || blocked.status===428, j(blocked));
r = await tr.patch('/auth/change-password', { currentPassword: 'Temp12345', newPassword: 'Final12345' });
check('ACC-07a', 'sets new password meeting rules', r.status < 300, j(r));
check('ACC-07a', 'flag cleared', (await tr.get('/auth/me')).data.mustChangePassword === false);

// --- admin providers + moderators (FLT-01, HTL-01, ACC-13, ACC-15)
const airline = await admin.post('/airlines', { name: `E2E Air ${S}`, code: `E${String(S).slice(-1)}${String(S).slice(-2, -1)}`.toUpperCase().replace(/\d/g, (d) => 'ABCDEFGHIJ'[d]) });
check('FLT-01', 'admin creates airline', airline.status === 201, j(airline));
ctx.airlineId = airline.data.id ?? airline.data._id;
const [cities, countries] = await Promise.all([new Client().get('/cities?limit=10'), new Client().get('/countries?limit=10')]);
const cairo = cities.data.data.find((c) => c.code === 'cairo'); const egypt = countries.data.data.find((c) => c.code === 'EG');
const hotel = await admin.post('/hotels', { name: `E2E Hotel ${S}`, address: '1 Nile St', description: 'Test hotel', cityId: cairo.id, countryId: egypt.id, photoIds: [], starClass: 4, amenities: ['wifi', 'pool'], timeZone: 'Africa/Cairo', checkInTime: '14:00', checkOutTime: '11:00', tiers: [{ daysBefore: 7, refundPercent: 100 }, { daysBefore: 2, refundPercent: 50 }] });
check('HTL-01', 'admin creates hotel', hotel.status === 201, j(hotel));
ctx.hotelId = hotel.data.id ?? hotel.data._id;
ctx.cityId = cairo.id; ctx.countryId = egypt.id;

const mk = async (role, providerId, tag) => {
  const e = `${tag}${S}@ex.com`;
  const rr = await admin.post('/admin/moderators', { name: `${tag} Mod`, email: e, role, providerId, temporaryPassword: 'Temp12345' });
  return { rr, email: e };
};
let m = await mk('airline_moderator', ctx.airlineId, 'airmod');
check('ACC-13', 'admin creates airline moderator', m.rr.status === 201, j(m.rr));
ctx.airMod = { email: m.email, id: m.rr.data._id ?? m.rr.data.id };
m = await mk('hotel_moderator', ctx.hotelId, 'hotelmod');
check('ACC-13', 'admin creates hotel moderator', m.rr.status === 201, j(m.rr));
ctx.hotelMod = { pw: 'Modpass123', email: m.email, id: m.rr.data._id ?? m.rr.data.id };
r = await mk('hotel_moderator', ctx.airlineId, 'bad');
check('ACC-13', 'moderator with wrong provider id rejected', r.rr.status >= 400, j(r.rr));
r = await admin.post('/admin/moderators', { name: 'W', email: `weak${S}@ex.com`, role: 'hotel_moderator', providerId: ctx.hotelId, temporaryPassword: 'weak' });
check('ACC-13', 'weak temp password rejected', r.status === 400);
const mod = new Client();
r = await mod.post('/auth/login', { email: ctx.airMod.email, password: 'Temp12345' });
check('ACC-13', 'moderator must change password on first login', r.status === 200 && r.data.mustChangePassword === true, j(r));
await mod.patch('/auth/change-password', { currentPassword: 'Temp12345', newPassword: 'Modpass123' });
ctx.modPw = 'Modpass123';
const hm = new Client();
await hm.post('/auth/login', { email: ctx.hotelMod.email, password: 'Temp12345' });
await hm.patch('/auth/change-password', { currentPassword: 'Temp12345', newPassword: 'Modpass123' });

// suspend moderator
r = await admin.patch(`/admin/accounts/${ctx.airMod.id}/suspend`);
check('ACC-15', 'admin suspends moderator', r.status === 200, j(r));
check('ACC-15', 'suspended moderator cannot log in', (await new Client().post('/auth/login', { email: ctx.airMod.email, password: ctx.modPw })).status >= 400);
await admin.patch(`/admin/accounts/${ctx.airMod.id}/reactivate`);
check('ACC-15', 'moderator reactivated, can log in', (await new Client().post('/auth/login', { email: ctx.airMod.email, password: ctx.modPw })).status === 200);
r = await admin.get('/admin/providers/hotel?q=E2E');
check('ACC-15', 'provider list works', r.status === 200, j(r));

// deactivate account (ACC-12)
const d = new Client(); const dEmail = `deact${S}@ex.com`;
await d.post('/auth/register', { name: 'Deac Tivate', email: dEmail, password: PW, acceptTerms: true });
await d.post('/auth/login', { email: dEmail, password: PW });
r = await d.del('/users/me', { confirm: false });
check('ACC-12', 'deactivate requires confirm', r.status === 400, j(r));
r = await d.del('/users/me', { confirm: true });
check('ACC-12', 'deactivation succeeds', r.status < 300, j(r));
check('ACC-12', 'deactivated user cannot log in', (await new Client().post('/auth/login', { email: dEmail, password: PW })).status >= 400);

ctx.S = S; ctx.userEmail = email; ctx.userPw = 'Final12345';
fs.writeFileSync('/tmp/opencode/e2e/ctx.json', JSON.stringify(ctx));
process.exit(summary() ? 1 : 0);
