/**
 * The blog with Member 1's REAL authentication: AuthModule, JwtAuthGuard,
 * RolesGuard and the OptionalJwtAuthGuard, no test guards. Users log in
 * through POST /api/auth/login and send the access_token cookie.
 */
import request from 'supertest';
import { Role } from '../../src/enums/role.enum';
import { UsersService } from '../../src/users/users.service';
import { createTestApp, TestContext } from './helpers';

const PASSWORD = 'Passw0rdOk';

describe('Blog with real login (e2e)', () => {
  let ctx: TestContext;
  let traveler: { id: string; cookie: string[] };
  let admin: { cookie: string[] };

  /** Logs in through Member 1's endpoint and returns the Set-Cookie headers. */
  const login = async (email: string) => {
    const res = await request(ctx.http).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
    const cookies = res.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('access_token='))).toBe(true);
    return cookies;
  };

  beforeAll(async () => {
    ctx = await createTestApp({ realAuth: true });
    const users = ctx.app.get(UsersService);
    const t = await users.create({ name: 'Real Traveler', email: 'traveler@example.com', password: PASSWORD });
    await users.create({ name: 'Real Admin', email: 'admin@example.com', password: PASSWORD, role: Role.ADMIN });
    traveler = { id: t.id as string, cookie: await login('traveler@example.com') };
    admin = { cookie: await login('admin@example.com') };
  });
  afterAll(() => ctx.close());

  const draft = { title: 'My real draft', content: 'Written after a real login.', status: 'draft' };

  it('RA1 POST /posts without a cookie -> 401', () => request(ctx.http).post('/api/posts').send(draft).expect(401));

  it('RA2 the test headers are not accepted: x-user-id without a cookie -> 401', () =>
    request(ctx.http).post('/api/posts').set('x-user-id', traveler.id).send(draft).expect(401));

  it('RA3 an admin cookie -> 403 (real RolesGuard: only travelers blog)', () =>
    request(ctx.http).post('/api/posts').set('Cookie', admin.cookie).send(draft).expect(403));

  it('RA4 POST /posts with the traveler cookie -> 201, author is the logged-in user; guest GET /posts -> 200', async () => {
    const res = await request(ctx.http).post('/api/posts').set('Cookie', traveler.cookie).send(draft).expect(201);
    expect(res.body.author.id).toBe(traveler.id);
    expect(res.body.author.displayName).toBe('Real Traveler');
    expect(res.body.status).toBe('draft');
    await request(ctx.http).get('/api/posts').expect(200);
  });

  it('RA5 optional auth recognises the logged-in author: own draft 200 with the cookie, 404 for a guest', async () => {
    const id = (await request(ctx.http).post('/api/posts').set('Cookie', traveler.cookie).send(draft).expect(201)).body.id;
    const mine = await request(ctx.http).get(`/api/posts/${id}`).set('Cookie', traveler.cookie).expect(200);
    expect(mine.body).toMatchObject({ id, status: 'draft' });
    await request(ctx.http).get(`/api/posts/${id}`).expect(404);
  });
});
