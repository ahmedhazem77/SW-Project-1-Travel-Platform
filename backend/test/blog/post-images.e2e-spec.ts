/**
 * Phase 2 checklist, steps 15-19 (images): uploads, limits, file validation,
 * ownership and file cleanup. BLG-10, GEN-08.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { A, as, B, createPost, createTestApp, JPEG, PNG, TestContext } from './helpers';

describe('Blog post images (e2e)', () => {
  let ctx: TestContext;
  let postId: string;
  let images: { id: string; url: string }[];

  beforeAll(async () => {
    ctx = await createTestApp();
    postId = (await createPost(ctx.http, A, { status: 'published' })).id;
  });
  afterAll(() => ctx.close());

  const upload = (userId: string, files: { buf: Buffer; name: string; type: string }[]) => {
    let req = as(request(ctx.http).post(`/api/posts/${postId}/images`), userId);
    for (const f of files) req = req.attach('images', f.buf, { filename: f.name, contentType: f.type });
    return req;
  };
  const jpg = (name: string) => ({ buf: JPEG, name, type: 'image/jpeg' });
  const filesOnDisk = () => readdirSync(ctx.uploadsDir);

  // ---- Step 15
  it('P2-15a A uploads 2 JPGs -> 201 with 2 images', async () => {
    const res = await upload(A, [jpg('a.jpg'), jpg('b.jpeg')]).expect(201);
    images = res.body.images;
    expect(images).toHaveLength(2);
    expect(filesOnDisk()).toHaveLength(2);
  });

  it('P2-15b the image URL serves the image bytes', async () => {
    const res = await request(ctx.http).get(images[0].url).expect(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(Buffer.compare(res.body as Buffer, JPEG)).toBe(0);
  });

  // ---- Step 16
  it('P2-16a uploading 4 more (2 + 4 > 5) -> 400 "you can add 3 more" (cap is 5 per post)', async () => {
    const res = await upload(A, Array.from({ length: 4 }, (_, i) => jpg(`${i}.jpg`))).expect(400);
    expect(res.body.message).toContain('you can add 3 more');
    expect(filesOnDisk()).toHaveLength(2);
  });

  it('P2-16b file over 5 MB -> 413', () =>
    upload(A, [{ buf: Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)]), name: 'big.jpg', type: 'image/jpeg' }]).expect(413));

  it('P2-16c .txt renamed to .png -> 415', () =>
    upload(A, [{ buf: Buffer.from('just some text'), name: 'fake.png', type: 'image/png' }]).expect(415));

  it('P2-16d GIF -> 415', () =>
    upload(A, [{ buf: Buffer.from('GIF89a........'), name: 'x.gif', type: 'image/gif' }]).expect(415));

  it('P2-16e PNG bytes named .jpg -> 415', () =>
    upload(A, [{ buf: PNG, name: 'x.jpg', type: 'image/jpeg' }]).expect(415));

  it('P2-16f no file -> 400', () =>
    as(request(ctx.http).post(`/api/posts/${postId}/images`), A).field('x', '1').expect(400));

  it('P2-16g rejected uploads left no files behind', () => expect(filesOnDisk()).toHaveLength(2));

  // ---- Step 17
  it("P2-17a B uploads to A's post -> 403", () => upload(B, [jpg('x.jpg')]).expect(403));

  it('P2-17b upload without auth -> 401', () =>
    request(ctx.http)
      .post(`/api/posts/${postId}/images`)
      .attach('images', JPEG, { filename: 'x.jpg', contentType: 'image/jpeg' })
      .expect(401));

  // ---- Step 18
  it('P2-18a A deletes one image -> 204 and its file is removed', async () => {
    const filename = images[0].url.split('/').pop()!;
    await as(request(ctx.http).delete(`/api/posts/${postId}/images/${images[0].id}`), A).expect(204);
    expect(existsSync(join(ctx.uploadsDir, filename))).toBe(false);
    expect(filesOnDisk()).toHaveLength(1);
  });

  it('P2-18b deleting the same image again -> 404', () =>
    as(request(ctx.http).delete(`/api/posts/${postId}/images/${images[0].id}`), A).expect(404));

  it("P2-18c B deletes an image of A's post -> 403", () =>
    as(request(ctx.http).delete(`/api/posts/${postId}/images/${images[1].id}`), B).expect(403));

  it('P2-18d invalid imageId -> 400', () =>
    as(request(ctx.http).delete(`/api/posts/${postId}/images/abc`), A).expect(400));

  // ---- Step 19 (with images)
  it('P2-19 A deletes the post -> 204, its remaining image file is removed', async () => {
    await as(request(ctx.http).delete(`/api/posts/${postId}`), A).expect(204);
    expect(filesOnDisk()).toHaveLength(0);
    await request(ctx.http).get(`/api/posts/${postId}`).expect(404);
  });
});
