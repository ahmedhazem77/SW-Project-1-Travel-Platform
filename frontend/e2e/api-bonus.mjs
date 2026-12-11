// API proof for the bonus requirements: ACC-02, ACC-07, GEN-01-B, BON-01, BON-02.
// Needs the backend running with SMTP -> Mailpit: API_URL=http://localhost:3001/api MAIL_API=http://localhost:8025 node e2e/api-bonus.mjs
// TEST HOOK: reset-link expiry and seeded bookings go through mongosh in the `sw-mongo` container (MONGO_DB, default sw_verify2).
import { execFileSync } from 'node:child_process';
import { Client, backendEnv, check, j, linkToken, mailTo, summary, verifyEmail, BASE } from './lib.mjs';

const env = backendEnv();
const S = Date.now();
const PW = 'Passw0rd1';
const mongo = (js) => execFileSync('docker', ['exec', 'sw-mongo', 'mongosh', '--quiet', '--port', '27017', process.env.MONGO_DB ?? 'sw_verify2', '--eval', js]).toString();
const admin = new Client();
await admin.post('/auth/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD });

// ---------- ACC-02 email verification
const email = `ver${S}@ex.com`;
const u = new Client();
let r = await u.post('/auth/register', { name: 'Vera Verify', email, password: PW, acceptTerms: true });
check('ACC-02', 'registration succeeds and user starts unverified', r.status === 201 && r.data.emailVerified === false, j(r));
await u.post('/auth/login', { email, password: PW });
const mail = await mailTo(email, /verify/i);
const token = linkToken(mail);
check('ACC-02', 'verification email with link arrives in the test inbox', !!token && /verify-email\?token=/.test(mail), mail);
const bookBody = { hotelId: '000000000000000000000000', checkIn: '2030-01-01', checkOut: '2030-01-02', rooms: [] };
r = await u.post('/hotel-bookings', bookBody, { headers: { 'Idempotency-Key': 'k1' } });
check('ACC-02', 'unverified user cannot create a hotel booking', r.status === 403 && /verify your email/i.test(JSON.stringify(r.data)), j(r));
r = await u.post('/flight-bookings/hold', {});
check('ACC-02', 'unverified user cannot hold a flight', r.status === 403 && /verify your email/i.test(JSON.stringify(r.data)), j(r));
r = await u.get('/hotel-bookings');
check('ACC-02', 'unverified user can still read own bookings', r.status === 200, j(r));
r = await new Client().get('/auth/verify-email?token=deadbeef');
check('ACC-02', 'bad verification token rejected', r.status === 400, j(r));
r = await u.post('/auth/resend-verification');
check('ACC-02', 'resend verification works while unverified', r.status === 200, j(r));
r = await new Client().get(`/auth/verify-email?token=${token}`);
check('ACC-02', 'older link is invalidated by the resend', r.status === 400, j(r));
const mails = JSON.parse(execFileSync('curl', ['-s', `${process.env.MAIL_API ?? 'http://localhost:8025'}/api/v1/search?query=to:${email}`]).toString()).messages;
const newest = mails.sort((a, b) => new Date(b.Created) - new Date(a.Created))[0];
const fresh = linkToken((JSON.parse(execFileSync('curl', ['-s', `${process.env.MAIL_API ?? 'http://localhost:8025'}/api/v1/message/${newest.ID}`]).toString())).Text);
r = await new Client().get(`/auth/verify-email?token=${fresh}`);
check('ACC-02', 'newest link verifies the email', r.status === 200, j(r));
r = await new Client().get(`/auth/verify-email?token=${fresh}`);
check('ACC-02', 'verification link is single use', r.status === 400, j(r));
r = await u.post('/hotel-bookings', bookBody, { headers: { 'Idempotency-Key': 'k2' } });
check('ACC-02', 'verified user passes the verification check', r.status !== 403 || !/verify your email/i.test(JSON.stringify(r.data)), j(r));
r = await u.post('/auth/resend-verification');
check('ACC-02', 'resend refused once verified', r.status === 409, j(r));
check('ACC-02', 'seeded admin (no flag) still signs in and counts as verified', (await admin.get('/auth/me')).data.role === 'admin');

// ---------- ACC-07 forgot / reset password
const pe = `pw${S}@ex.com`;
const p = new Client();
await p.post('/auth/register', { name: 'Pia Password', email: pe, password: PW, acceptTerms: true });
const known = await new Client().post('/auth/forgot-password', { email: pe });
const unknown = await new Client().post('/auth/forgot-password', { email: `nobody${S}@ex.com` });
check('ACC-07', 'same status and body for known and unknown email', known.status === 200 && unknown.status === 200 && JSON.stringify(known.data) === JSON.stringify(unknown.data), j([known, unknown]));
check('ACC-07', 'invalid email format rejected', (await new Client().post('/auth/forgot-password', { email: 'nope' })).status === 400);
const t1 = linkToken(await mailTo(pe, /reset/i));
check('ACC-07', 'reset email with link arrives', !!t1);
await new Client().post('/auth/forgot-password', { email: pe });
const getResetTokens = async () => {
  const list = JSON.parse(execFileSync('curl', ['-s', `${process.env.MAIL_API ?? 'http://localhost:8025'}/api/v1/search?query=to:${pe}`]).toString()).messages.filter((m) => /reset/i.test(m.Subject));
  return Promise.all(list.sort((a, b) => new Date(a.Created) - new Date(b.Created)).map(async (m) => linkToken(JSON.parse(execFileSync('curl', ['-s', `${process.env.MAIL_API ?? 'http://localhost:8025'}/api/v1/message/${m.ID}`]).toString()).Text)));
};
let tokens = [];
for (let i = 0; i < 10 && tokens.length < 2; i++) { tokens = await getResetTokens(); await new Promise((res) => setTimeout(res, 500)); }
const [oldTok, newTok] = tokens;
r = await new Client().post('/auth/reset-password', { token: oldTok, newPassword: 'Newpass123' });
check('ACC-07', 'a newer request invalidates the previous link', r.status === 400, j(r));
r = await new Client().post('/auth/reset-password', { token: newTok, newPassword: 'weak' });
check('ACC-07', 'weak new password rejected', r.status === 400, j(r));
await p.post('/auth/login', { email: pe, password: PW });
r = await new Client().post('/auth/reset-password', { token: newTok, newPassword: 'Newpass123' });
check('ACC-07', 'valid link resets the password', r.status === 200, j(r));
check('ACC-07', 'old password no longer works', (await new Client().post('/auth/login', { email: pe, password: PW })).status === 401);
check('ACC-07', 'new password works', (await new Client().post('/auth/login', { email: pe, password: 'Newpass123' })).status === 200);
check('ACC-07', 'existing sessions were revoked', (await p.get('/auth/me')).status === 401);
r = await new Client().post('/auth/reset-password', { token: newTok, newPassword: 'Another123' });
check('ACC-07', 'link is single use', r.status === 400, j(r));
await new Client().post('/auth/forgot-password', { email: pe });
mongo(`db.users.updateOne({email:'${pe}'},{$set:{passwordResetExpires:new Date(Date.now()-1000)}})`);
let after = [];
for (let i = 0; i < 10 && after.length < 3; i++) { after = await getResetTokens(); await new Promise((res) => setTimeout(res, 500)); }
r = await new Client().post('/auth/reset-password', { token: after[after.length - 1], newPassword: 'Another123' });
check('ACC-07', 'expired link (30 min) rejected', r.status === 400, j(r));
const expiry = mongo(`const x=db.users.findOne({email:'${pe}'});x.passwordResetExpires?'has':'none'`);
check('ACC-07', 'token stored only as hash', mongo(`db.users.findOne({email:'${pe}'}).passwordResetTokenHash.length`).trim() === '64' && !mongo(`JSON.stringify(db.users.findOne({email:'${pe}'}))`).includes(after[after.length - 1]));

// ---------- GEN-01-B email notifications (account suspension is a GEN-01 event)
const ne = `note${S}@ex.com`;
const n = new Client();
r = await n.post('/auth/register', { name: 'Nia Notified', email: ne, password: PW, acceptTerms: true });
const nid = r.data.id ?? r.data._id;
r = await admin.patch(`/admin/accounts/${nid}/suspend`);
const inapp = r.ok;
const suspendMail = await mailTo(ne, /suspend/i);
check('GEN-01-B', 'GEN-01 event is also delivered by email', inapp && !!suspendMail, `${r.status} ${suspendMail}`);
await admin.patch(`/admin/accounts/${nid}/reactivate`);
await n.post('/auth/login', { email: ne, password: PW });
const notes = (await n.get('/notifications')).data;
check('GEN-01-B', 'in-app notification still created next to the email', notes.items?.some((x) => /suspend/i.test(x.type + x.title)), j(notes));

// ---------- BON-02 favourites
const cities = (await new Client().get('/cities?limit=10')).data.data;
const countries = (await new Client().get('/countries?limit=10')).data.data;
const cairo = cities.find((c) => c.code === 'cairo'); const egypt = countries.find((c) => c.code === 'EG');
const hotel = await admin.post('/hotels', { name: `Fav Hotel ${S}`, address: '1 Nile St', description: 'Test hotel', cityId: cairo.id, countryId: egypt.id, photoIds: [], starClass: 4, amenities: ['wifi'], timeZone: 'Africa/Cairo', checkInTime: '14:00', checkOutTime: '11:00', tiers: [{ daysBefore: 7, refundPercent: 100 }] });
const hotelId = hotel.data.id;
const fe = `fav${S}@ex.com`;
const f = new Client();
await f.post('/auth/register', { name: 'Fay Favourite', email: fe, password: PW, acceptTerms: true });
await f.post('/auth/login', { email: fe, password: PW });
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const pub = await f.post('/itineraries', { title: `Public trip ${S}`, startDate: day(30), countryIds: [egypt.id], visibility: 'public' });
const priv = await f.post('/itineraries', { title: 'Private trip', startDate: day(30), countryIds: [egypt.id] });
const pubId = pub.data.id ?? pub.data._id; const privId = priv.data.id ?? priv.data._id;
check('BON-02', 'guests cannot use favourites', (await new Client().get('/favourites')).status === 401);
check('BON-02', 'save a hotel', (await f.put(`/favourites/hotel/${hotelId}`)).status === 200);
check('BON-02', 'saving twice is harmless', (await f.put(`/favourites/hotel/${hotelId}`)).status === 200);
check('BON-02', 'save a public itinerary', (await f.put(`/favourites/itinerary/${pubId}`)).status === 200);
r = await f.put(`/favourites/itinerary/${privId}`);
check('BON-02', 'a private itinerary cannot be saved', r.status === 404, j(r));
check('BON-02', 'unknown hotel / bad id / bad type rejected', (await f.put('/favourites/hotel/000000000000000000000000')).status === 404 && (await f.put('/favourites/hotel/xyz')).status === 400 && (await f.put(`/favourites/flight/${hotelId}`)).status === 400);
r = await f.get('/favourites');
check('BON-02', 'list returns both with names', r.data.length === 2 && r.data.some((x) => x.targetType === 'hotel' && x.title === `Fav Hotel ${S}`) && r.data.some((x) => x.targetType === 'itinerary' && x.title === `Public trip ${S}`), j(r));
check('BON-02', 'list can filter by type', (await f.get('/favourites?type=hotel')).data.length === 1);
r = await f.get('/favourites/ids');
check('BON-02', 'ids endpoint lists saved ids', r.data.hotel.includes(hotelId) && r.data.itinerary.includes(pubId), j(r));
const other = new Client();
await other.post('/auth/register', { name: 'Otto Other', email: `fo${S}@ex.com`, password: PW, acceptTerms: true });
await other.post('/auth/login', { email: `fo${S}@ex.com`, password: PW });
check('BON-02', 'favourites are private to their user', (await other.get('/favourites')).data.length === 0);
check('BON-02', 'unsave a hotel', (await f.del(`/favourites/hotel/${hotelId}`)).status === 200 && (await f.get('/favourites')).data.length === 1);
await f.patch(`/itineraries/${pubId}`, { visibility: 'private' });
r = await f.get('/favourites');
check('BON-02', 'itinerary turned private shows as unavailable (removable)', r.data.length === 1 && r.data[0].available === false, j(r));
check('BON-02', 'unavailable entry can be removed', (await f.del(`/favourites/itinerary/${pubId}`)).status === 200 && (await f.get('/favourites')).data.length === 0);

// ---------- BON-01 analytics
check('BON-01', 'non-admin cannot read analytics', (await f.get('/admin/analytics')).status === 403);
check('BON-01', 'guest cannot read analytics', (await new Client().get('/admin/analytics')).status === 401);
r = await admin.get('/admin/analytics');
check('BON-01', 'default period returns totals and providers', r.status === 200 && r.data.totals && Array.isArray(r.data.providers) && r.data.from && r.data.to, j(r));
check('BON-01', 'reversed period rejected', (await admin.get('/admin/analytics?from=2026-12-01&to=2026-11-01')).status === 400);
check('BON-01', 'malformed date rejected', (await admin.get('/admin/analytics?from=soon')).status === 400);
const now = new Date().toISOString();
const bk = (status, total) => `{ownerId:ObjectId(),reference:'AN${S}'+Math.random(),status:'${status}',total:${total},currency:'USD',hotelId:ObjectId('${hotelId}'),terms:{hotelName:'Fav Hotel ${S}'},checkIn:'2030-01-01',checkOut:'2030-01-02',createdAt:new Date('${now}'),updatedAt:new Date('${now}')}`;
mongo(`db.hotelBookings.insertMany([${bk('confirmed', 10000)},${bk('completed', 5000)},${bk('cancelled', 7000)},${bk('expired', 3000)}])`);
r = await admin.get(`/admin/analytics?from=${day(-1)}&to=${day(1)}`);
const row = r.data.providers?.find((x) => x.providerId === hotelId);
check('BON-01', 'bookings and revenue per provider (paid only; cancelled counted apart)', row && row.bookings === 2 && row.revenueMinor === 15000 && row.cancelled === 1 && row.name === `Fav Hotel ${S}`, j(r));
r = await admin.get(`/admin/analytics?from=${day(-30)}&to=${day(-10)}`);
check('BON-01', 'period filter excludes bookings outside it', !r.data.providers?.some((x) => x.providerId === hotelId), j(r));
process.exit(summary() ? 1 : 0);
