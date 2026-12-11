// API-level proof: blog, comments, likes, tags, authors, reports, admin moderation, audit logs, notifications.
// Run after api-accounts (and after api-hotels/api-itineraries so reports can target reviews/itineraries).
import { Client, check, j, summary, backendEnv, waitFor } from './lib.mjs';
import fs from 'node:fs';
const ctx = JSON.parse(fs.readFileSync('/tmp/opencode/e2e/ctx.json'));
const id = (x) => x?.id ?? x?._id;
const items = (d) => d.items ?? d.data ?? d.posts ?? (Array.isArray(d) ? d : []);
const t = new Client(); let r = await t.post('/auth/login', { email: ctx.userEmail, password: 'Final12345' });
const uid = id(r.data);
const o = new Client(); const oe = `e2e.b.${Date.now()}@example.com`;
await o.post('/auth/register', { name: 'Bella Blogger', email: oe, password: 'Final12345x', acceptTerms: true });
const ou = (await o.post('/auth/login', { email: oe, password: 'Final12345x' })).data;
const g = new Client();
const admin = new Client(); const env = backendEnv();
await admin.post('/auth/login', { email: env.ADMIN_EMAIL ?? 'admin@example.com', password: env.ADMIN_PASSWORD });
const tag = 'tag' + Date.now().toString(36);

r = await g.post('/posts', { title: 'x', content: 'y' });
check('ACC-10', 'guest cannot create post', r.status === 401);
r = await t.post('/posts', { title: '', content: '' });
check('BLG-01', 'empty title/body rejected', r.status === 400);
r = await t.post('/posts', { title: 'Draft post', content: 'draft body', status: 'draft', tags: [tag] });
check('BLG-01', 'save as draft', r.status === 201 && r.data.status === 'draft', j(r)); const P0 = id(r.data);
r = await g.get(`/posts/${P0}`);
check('BLG-01', 'draft hidden from guests', r.status === 404 || r.status === 403, j(r));
r = await g.get(`/posts?q=Draft%20post`);
check('BLG-01', 'draft not in public list/search', !items(r.data).some((p) => id(p) === P0));
r = await t.post('/posts', { title: 'Cairo food tour ' + tag, content: 'Koshary and more', status: 'published', tags: [tag, 'food'] });
check('BLG-01', 'publish post', r.status === 201 && r.data.status === 'published', j(r)); const P = id(r.data);
r = await t.post('/posts', { title: 'T', content: 'c', tags: ['1', '2', '3', '4', '5', '6'] });
check('BLG-08', 'more than 5 tags rejected', r.status === 400, j(r));
r = await t.post('/posts', { title: 'T', content: 'c', tags: ['x'.repeat(31)] });
check('BLG-08', 'tag over 30 chars rejected', r.status === 400, j(r));
r = await t.get('/posts/mine');
check('BLG-03', 'my posts include drafts w/ like+comment counts', items(r.data).some((p) => id(p) === P0) && j(items(r.data)[0]).match(/like/i) && /comment/i.test(j(items(r.data)[0])), j(items(r.data)[0]));
r = await t.get('/posts/mine?status=draft');
check('BLG-03', 'filter drafts', items(r.data).every((p) => p.status === 'draft') && items(r.data).length >= 1);
r = await t.patch(`/posts/${P0}`, { status: 'published', title: 'Draft post now published', tags: [tag, 'edited'] });
check('BLG-04', 'edit + publish draft; tags editable (BLG-08)', r.status === 200 && r.data.status === 'published', j(r));
r = await o.patch(`/posts/${P}`, { title: 'hax' });
check('BLG-04', "cannot edit someone else's post", r.status === 403 || r.status === 404, j(r));
r = await o.del(`/posts/${P}`);
check('BLG-04', "cannot delete someone else's post", r.status === 403 || r.status === 404, j(r));

// browse/search
r = await g.get(`/posts?tag=${tag}`);
check('BLG-02', 'guest lists posts filtered by tag', items(r.data).length >= 2, j(r));
r = await g.get(`/posts?q=${tag}`);
check('BLG-09', 'keyword in title/tags', items(r.data).some((p) => id(p) === P), j(r));
r = await g.get(`/posts?q=Tara`);
check('BLG-09', 'keyword matches author name', items(r.data).some((p) => id(p) === P), j(r));
r = await g.get(`/posts?q=zzzzznomatch`);
check('BLG-09', 'no results => empty list', r.status === 200 && items(r.data).length === 0, j(r));
r = await g.get(`/tags/${tag}/posts`);
check('BLG-08', 'tag page lists matching posts', items(r.data).length >= 2, j(r));
r = await g.get('/tags');
check('BLG-08', 'tags listing', r.status === 200 && j(r).includes(tag), j(r));
r = await g.get(`/posts/${P}`);
check('BLG-02', 'guest opens post (title, author, date, body, tags, likes, comments)', r.status === 200 && r.data.content && r.data.tags?.length, j(r));
console.log('  post keys', Object.keys(r.data).join());

// likes + comments
r = await g.post(`/posts/${P}/like`);
check('ACC-10', 'guest cannot like', r.status === 401);
r = await o.post(`/posts/${P}/like`);
check('BLG-06', 'like post', r.status === 201 || r.status === 200, j(r));
r = await o.post(`/posts/${P}/like`);
check('BLG-06', 'like only once', r.status === 409 || r.status === 400 || (r.status < 300 && (r.data.likeCount ?? r.data.likes) === 1), j(r));
r = await g.get(`/posts/${P}`);
check('BLG-06', 'like count 1', (r.data.likeCount ?? r.data.likes) === 1, j(r.data.likeCount ?? r.data.likes));
r = await o.del(`/posts/${P}/like`);
check('BLG-06', 'remove like', r.status === 200 || r.status === 204, j(r));
r = await g.get(`/posts/${P}`);
check('BLG-06', 'like count 0 again', (r.data.likeCount ?? r.data.likes) === 0);
await o.post(`/posts/${P}/like`);
r = await g.post(`/posts/${P}/comments`, { content: 'hi' });
check('ACC-10', 'guest cannot comment', r.status === 401);
r = await o.post(`/posts/${P}/comments`, { content: '' });
check('BLG-05', 'empty comment rejected', r.status === 400);
r = await o.post(`/posts/${P}/comments`, { content: 'x'.repeat(501) });
check('BLG-05', 'comment >500 chars rejected', r.status === 400);
r = await o.post(`/posts/${P}/comments`, { content: 'first!' }); const C1 = id(r.data);
check('BLG-05', 'comment on published post', r.status === 201, j(r));
await t.post(`/posts/${P}/comments`, { content: 'second' });
r = await g.get(`/posts/${P}/comments`);
check('BLG-05', 'comments chronological', items(r.data).map((c) => c.content).join() === 'first!,second', j(r));
r = await o.post(`/posts/${P}/comments`.replace(P, 'bad'), { content: 'x' });
const dr = await t.get(`/posts/mine?status=draft`);
r = await t.patch(`/comments/${C1}`, { content: 'hax' });
check('BLG-07', "cannot edit someone else's comment", r.status === 403 || r.status === 404, j(r));
r = await o.patch(`/comments/${C1}`, { content: 'first! (edited)' });
check('BLG-07', 'edit own comment', r.status === 200, j(r));
await t.post('/posts', { title: 'Draft only', content: 'd', status: 'draft' }).then(async (d) => {
  const rr = await o.post(`/posts/${id(d.data)}/comments`, { content: 'nope' });
  check('BLG-05', 'cannot comment on a draft', rr.status >= 400, j(rr));
});
// notifications / interaction ordering
r = await g.get(`/posts?tag=${tag}&sort=popular`);
console.log('  popular sort ->', r.status);
r = await g.get(`/posts?q=${tag}`);
const order = items(r.data).map(id);
check('BLG-09', 'ordered by interactions (likes+comments) desc', order[0] === P, order.join());

// images
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const up = (c, n = 1, data = png, type = 'image/png') => { const f = new FormData(); for (let i = 0; i < n; i++) f.append('images', new Blob([data], { type }), `a${i}.png`); return c.post(`/posts/${P}/images`, f); };
r = await up(t);
check('BLG-10', 'attach image to post', r.status === 201 || r.status === 200, j(r));
r = await up(o);
check('BLG-10', "cannot attach to someone else's post", r.status === 403 || r.status === 404, j(r));
r = await up(t, 5);
check('GEN-08', '6th image rejected (limit 5 per post)', r.status === 400 || r.status === 409, j(r));
r = await up(t, 1, Buffer.from('<?php echo 1;'), 'image/png');
check('GEN-08', 'non-image bytes rejected', r.status === 400 || r.status === 415, j(r));
r = await g.get(`/posts/${P}`);
const pim = r.data.images ?? [];
check('BLG-10', 'image URL served', pim.length >= 1 && (await fetch((pim[0].url ?? pim[0]).startsWith('http') ? (pim[0].url ?? pim[0]) : new URL(process.env.API_URL ?? 'http://localhost:4000/api').origin + (pim[0].url ?? pim[0]))).status === 200, j(pim));
r = await t.del(`/posts/${P}/images/${id(pim[0])}`);
check('BLG-10', 'remove image', r.status === 200 || r.status === 204, j(r));

// authors
r = await g.get(`/authors/${uid}`);
check('BLG-12', 'public author page (name, join date, published posts, public itineraries)', r.status === 200 && j(r.data).includes('Tara') && /joined|createdAt|memberSince/i.test(JSON.stringify(r.data)) && !j(r.data).includes('Draft only'), JSON.stringify(r.data).slice(0, 400));
console.log('  author keys', Object.keys(r.data).join());

// reports GEN-09/10
r = await g.post('/reports', { targetType: 'post', targetId: P, reason: 'spam' });
check('ACC-10', 'guest cannot report', r.status === 401);
r = await o.post('/reports', { targetType: 'post', targetId: P, reason: 'spam', description: 'test' });
check('GEN-09', 'report post', r.status === 201, j(r)); const R1 = id(r.data);
r = await o.post('/reports', { targetType: 'post', targetId: P, reason: 'harassment' });
check('GEN-09', 'at most once per item', r.status === 409 || r.status === 400, j(r));
r = await t.post('/reports', { targetType: 'comment', targetId: C1, reason: 'spam' });
check('GEN-09', 'report comment', r.status === 201, j(r)); const R2 = id(r.data);
r = await o.post('/reports', { targetType: 'post', targetId: P, reason: 'nonsense' });
check('GEN-09', 'invalid reason rejected', r.status === 400);
r = await t.post('/reports', { targetType: 'post', targetId: 'bad', reason: 'spam' });
check('GEN-09', 'invalid target id rejected', r.status === 400 || r.status === 404);
const it = (await t.post('/itineraries', { title: 'Reportable', startDate: '2027-06-01', countryIds: [ctx.countryId], visibility: 'public' })).data;
r = await o.post('/reports', { targetType: 'itinerary', targetId: id(it), reason: 'other', description: 'bad itinerary' });
check('GEN-09', 'report itinerary', r.status === 201, j(r)); const R3 = id(r.data);
r = await o.get('/reports/mine');
check('GEN-09', 'my reports listed', items(r.data).length >= 2, j(r));
r = await t.get('/admin/reports');
check('GEN-10', 'non-admin cannot list reports', r.status === 403);
r = await admin.get('/admin/reports?status=open');
check('GEN-10', 'admin lists open reports', r.status === 200 && items(r.data).length >= 3, j(r));
r = await admin.patch(`/admin/reports/${R2}`, { action: 'dismiss' });
check('GEN-10', 'dismiss report', r.status === 200, j(r));
r = await admin.patch(`/admin/reports/${R1}`, { action: 'hide' });
check('GEN-10', 'hide reported post', r.status === 200, j(r));
r = await g.get(`/posts/${P}`);
check('GEN-10', 'hidden post gone for guests', r.status === 404 || r.status === 403, j(r));
r = await o.get(`/posts/${P}`);
check('GEN-10', 'hidden post not visible to other users', r.status === 404 || r.status === 403, j(r));
r = await t.get(`/posts/${P}`);
check('GEN-10', 'hidden post visible to its author', r.status === 200, j(r));
r = await admin.get(`/posts/${P}`);
check('GEN-10', 'hidden post visible to admin', r.status === 200, j(r));
r = await admin.patch(`/admin/reports/${R3}`, { action: 'delete' });
check('GEN-10', 'delete reported itinerary', r.status === 200, j(r));
r = await t.get(`/itineraries/${id(it)}`);
check('GEN-10', 'deleted itinerary gone', r.status === 404, j(r));
r = await admin.patch(`/admin/reports/${R1}`, { action: 'dismiss' });
check('GEN-10', 'already resolved report cannot be re-resolved', r.status === 409 || r.status === 400 || r.status === 404, j(r));
r = await admin.patch(`/admin/content/post/${P0}/hide`);
check('GEN-10', 'admin hides post directly', r.status === 200, j(r));
r = await admin.del(`/admin/content/post/${P0}`);
check('GEN-10', 'admin deletes post directly', r.status === 200 || r.status === 204, j(r));
r = await admin.del(`/admin/content/comment/${C1}`);
check('GEN-10', 'admin deletes comment directly', r.status === 200 || r.status === 204, j(r));
r = await t.del(`/admin/content/post/${P}`);
check('GEN-10', 'non-admin cannot moderate content', r.status === 403);
r = await admin.get('/admin/reports?status=open');
check('GEN-10', 'resolved reports leave the open list', !items(r.data).some((x) => [R1, R2, R3].includes(id(x))), j(r));

// ACC-17 / GEN-07 admin bookings + audit
r = await admin.get('/admin/bookings');
check('ACC-17', 'admin lists all bookings (flight+hotel)', r.status === 200 && items(r.data).length > 0, j(r));
r = await admin.get('/admin/bookings?type=flight&status=confirmed');
check('ACC-17', 'admin filters bookings', r.status === 200, j(r));
r = await admin.get('/admin/audit-logs');
const logs = items(r.data);
check('GEN-07', 'audit log has admin actions (suspend/delete/hide)', logs.length > 0 && /suspend|delete|hide/i.test(JSON.stringify(logs)), j(logs.slice(0, 2)));
r = await t.get('/admin/audit-logs');
check('GEN-07', 'audit log admin-only', r.status === 403);
r = await admin.get('/admin/audit-logs?page=1');
check('GEN-05', 'audit log is paginated (page size 10)', items(r.data).length <= 10, String(items(r.data).length));
r = await admin.get('/admin/accounts?page=1');
check('GEN-05', 'accounts list page size 10', items(r.data).length <= 10, String(items(r.data).length));

// GEN-01 notifications
const n = (await t.get('/notifications')).data;
const nl = items(n);
check('GEN-01', 'notification list', nl.length > 0, j(n));
r = await t.get('/notifications/unread-count');
const before = r.data.unreadCount;
check('GEN-01', 'unread count', typeof before === 'number', j(r));
if (nl[0]) { r = await t.patch(`/notifications/${id(nl[0])}/read`); check('GEN-01', 'mark one as read', r.status === 200, j(r)); }
r = await t.patch('/notifications/read-all');
check('GEN-01', 'mark all read', r.status === 200, j(r));
check('GEN-01', 'unread count 0 after read-all', (await t.get('/notifications/unread-count')).data.unreadCount === 0);
r = await o.patch(`/notifications/${id(nl[0])}/read`);
check('GEN-01', "cannot read another user's notification", r.status === 403 || r.status === 404, j(r));
r = await g.get('/notifications');
check('ACC-10', 'guest cannot list notifications', r.status === 401);
summary();
