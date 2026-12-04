/**
 * Media records and trusted lookup for other modules (GEN-08):
 * POST /media/images, media_assets records, MediaLookupService.resolveOwned
 * (Member 3 binds it to HOTEL_MEDIA), soft delete, and the blog image flow.
 */
import { BadRequestException, Global, Module } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import request from 'supertest';
import { MediaLookupModule } from '../../src/media/lookup/media-lookup.module';
import { MediaLookupService } from '../../src/media/lookup/media-lookup.service';
import { MediaService } from '../../src/media/media.service';
import { MediaAsset } from '../../src/media/schemas/media-asset.schema';
import { A, as, B, createPost, createTestApp, JPEG, PNG, TestContext } from './helpers';

const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x24, 0, 0, 0]), Buffer.from('WEBP'), Buffer.alloc(52, 3)]);
const ADMIN = '507f1f77bcf86cd799439099';
const SRC = resolve(__dirname, '../../src');

type File = { buf: Buffer; name: string; type: string };
const jpg: File = { buf: JPEG, name: 'a.jpg', type: 'image/jpeg' };
const png: File = { buf: PNG, name: 'b.png', type: 'image/png' };
const webp: File = { buf: WEBP, name: 'c.webp', type: 'image/webp' };

describe('Media records and MediaLookupService (e2e)', () => {
  let ctx: TestContext;
  let lookup: MediaLookupService;
  let media: MediaService;
  let assets: Model<MediaAsset>;

  beforeAll(async () => {
    ctx = await createTestApp();
    lookup = ctx.app.get(MediaLookupService);
    media = ctx.app.get(MediaService);
    assets = ctx.app.get(getModelToken(MediaAsset.name));
  });
  afterAll(() => ctx.close());

  const upload = (userId: string | null, files: File[]) => {
    let req = request(ctx.http).post('/api/media/images');
    if (userId) req = as(req, userId);
    for (const f of files) req = req.attach('images', f.buf, { filename: f.name, contentType: f.type });
    return req;
  };
  const actor = (id: string, role = 'traveler') => ({ userId: new Types.ObjectId(id), role });
  const record = (id: string) => ctx.db.collection('media_assets').findOne({ _id: new Types.ObjectId(id) });
  const filesOnDisk = () => readdirSync(ctx.uploadsDir);
  /** Uploads one JPEG as `userId` through the endpoint and returns its asset id. */
  const uploadOne = async (userId: string) => (await upload(userId, [jpg]).expect(201)).body[0].id as string;

  // ---------------------------------------------------------------- POST /media/images
  describe('POST /media/images', () => {
    it('MA1 JPEG + PNG -> 201 [{ id, url, filename, mimeType, size, uploadedAt }]; records with owner, mime, bytes', async () => {
      const res = await upload(A, [jpg, png]).expect(201);
      expect(res.body).toHaveLength(2);
      expect(Object.keys(res.body[0]).sort()).toEqual(['filename', 'id', 'mimeType', 'size', 'uploadedAt', 'url']);
      expect(res.body.map((i: { mimeType: string }) => i.mimeType)).toEqual(['image/jpeg', 'image/png']);

      for (const [i, buf] of [JPEG, PNG].entries()) {
        const img = res.body[i];
        expect(img.url).toBe(`/api/media/${img.filename}`);
        const rec = await record(img.id);
        expect(rec).toMatchObject({ filename: img.filename, url: img.url, mimeType: img.mimeType, size: buf.length });
        expect(rec!.ownerId.toString()).toBe(A);
        expect(rec!.uploadedAt).toBeInstanceOf(Date);
        expect(rec).not.toHaveProperty('deletedAt');
        expect(existsSync(join(ctx.uploadsDir, img.filename))).toBe(true);
      }
      // The URL serves the PNG bytes.
      const served = await request(ctx.http).get(res.body[1].url).expect(200);
      expect(served.headers['content-type']).toBe('image/png');
    });

    it('MA1b WebP (real bytes, .webp name) is rejected -> 415, nothing stored (only JPG and PNG are allowed)', async () => {
      const before = [await assets.countDocuments(), filesOnDisk().length];
      await upload(A, [webp]).expect(415);
      await upload(A, [jpg, webp]).expect(415);
      expect([await assets.countDocuments(), filesOnDisk().length]).toEqual(before);
    });

    it('MA2 guest -> 401; no file -> 400; 6 files -> 400; nothing stored', async () => {
      const before = [await assets.countDocuments(), filesOnDisk().length];
      await upload(null, [jpg]).expect(401);
      await upload(A, []).expect(400);
      await upload(A, Array.from({ length: 6 }, () => jpg)).expect(400);
      expect([await assets.countDocuments(), filesOnDisk().length]).toEqual(before);
    });

    it('MA3 bytes that do not match the extension -> 415, no record and no file (even when sent with a valid file)', async () => {
      const before = [await assets.countDocuments(), filesOnDisk().length];
      await upload(A, [{ buf: PNG, name: 'x.jpg', type: 'image/jpeg' }]).expect(415);
      await upload(A, [jpg, { buf: Buffer.from('not an image'), name: 'y.webp', type: 'image/webp' }]).expect(415);
      expect([await assets.countDocuments(), filesOnDisk().length]).toEqual(before);
    });
  });

  // ---------------------------------------------------------------- resolveOwned
  describe('MediaLookupService.resolveOwned', () => {
    let ids: { jpeg: string; png: string; jpeg2: string };

    beforeAll(async () => {
      const res = await upload(A, [jpg, png, jpg]).expect(201);
      ids = { jpeg: res.body[0].id, png: res.body[1].id, jpeg2: res.body[2].id };
    });

    it('MA4 returns every type unfiltered, one per id, in the requested order; { id, url, mime, bytes }', async () => {
      const out = await lookup.resolveOwned([ids.jpeg2, ids.jpeg, ids.png], actor(A));
      expect(out.map((o) => [o.id, o.mime, o.bytes])).toEqual([
        [ids.jpeg2, 'image/jpeg', JPEG.length],
        [ids.jpeg, 'image/jpeg', JPEG.length],
        [ids.png, 'image/png', PNG.length],
      ]);
      expect(Object.keys(out[0]).sort()).toEqual(['bytes', 'id', 'mime', 'url']);
      expect(out[0].url).toBe((await record(ids.jpeg2))!.url);
    });

    it('MA5 uses a single find query', async () => {
      const find = jest.spyOn(assets, 'find');
      try {
        await lookup.resolveOwned([ids.jpeg, ids.png, ids.jpeg2], actor(A));
        expect(find).toHaveBeenCalledTimes(1);
      } finally {
        find.mockRestore();
      }
    });

    it.each([
      ['another user', () => [ids.jpeg], B],
      ['an unknown id', () => [ids.jpeg, '6735f0c2a1b2c3d4e5f60799'], A],
      ['a malformed id', () => [ids.jpeg, 'abc'], A],
    ])('MA6 rejects %s with 400', async (_label, idsFor, user) => {
      await expect(lookup.resolveOwned(idsFor(), actor(user))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('MA7 admin may resolve another user\'s asset; empty list -> []', async () => {
      const out = await lookup.resolveOwned([ids.png], actor(ADMIN, 'admin'));
      expect(out).toEqual([{ id: ids.png, url: expect.any(String), mime: 'image/png', bytes: PNG.length }]);
      expect(await lookup.resolveOwned([], actor(A))).toEqual([]);
    });

    it('MA8 deleteImage removes the file AND sets deletedAt; the asset no longer resolves (owner or admin)', async () => {
      const id = await uploadOne(A);
      const { filename } = (await record(id))!;
      await media.deleteImage(filename);
      expect((await record(id))!.deletedAt).toBeInstanceOf(Date);
      expect(existsSync(join(ctx.uploadsDir, filename))).toBe(false);
      await expect(lookup.resolveOwned([id], actor(A))).rejects.toBeInstanceOf(BadRequestException);
      await expect(lookup.resolveOwned([id], actor(ADMIN, 'admin'))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('MA9 saveImages without an owner (existing callers) still works; only an admin can resolve that record', async () => {
      const [saved] = await media.saveImages([
        { originalname: 'old.jpg', mimetype: 'image/jpeg', size: JPEG.length, buffer: JPEG } as Express.Multer.File,
      ]);
      expect(Object.keys(saved).sort()).toEqual(['filename', 'id', 'mimeType', 'size', 'uploadedAt', 'url']);
      expect(await record(saved.id)).not.toHaveProperty('ownerId');
      await expect(lookup.resolveOwned([saved.id], actor(A))).rejects.toBeInstanceOf(BadRequestException);
      expect((await lookup.resolveOwned([saved.id], actor(ADMIN, 'admin')))[0].id).toBe(saved.id);
    });
    it('MA9b saveImages accepts a string owner id containing digits and rejects a malformed one', async () => {
      const file = () => ({ originalname: 'o.jpg', mimetype: 'image/jpeg', size: JPEG.length, buffer: JPEG }) as Express.Multer.File;
      const [saved] = await media.saveImages([file()], A);
      expect((await record(saved.id))?.ownerId).toEqual(new Types.ObjectId(A));
      await expect(media.saveImages([file()], 'not-an-object-id-at-all!!')).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  // ---------------------------------------------------------------- blog post images
  it('MA10 blog post images: records owned by the author; post shape unchanged; removing an image or the post sets deletedAt', async () => {
    const postId = (await createPost(ctx.http, A, { status: 'published' })).id;
    let req = as(request(ctx.http).post(`/api/posts/${postId}/images`), A);
    for (const f of [jpg, png]) req = req.attach('images', f.buf, { filename: f.name, contentType: f.type });
    const images = (await req.expect(201)).body.images as { id: string; filename?: string; url: string }[];

    const stored = (await ctx.db.collection('posts').findOne({ _id: new Types.ObjectId(postId) }))!.images;
    expect(Object.keys(stored[0]).sort()).toEqual(['_id', 'filename', 'mimeType', 'size', 'uploadedAt', 'url']);
    const recs = await ctx.db.collection('media_assets').find({ filename: { $in: stored.map((s: { filename: string }) => s.filename) } }).toArray();
    expect(recs.map((r) => r.ownerId.toString())).toEqual([A, A]);

    await as(request(ctx.http).delete(`/api/posts/${postId}/images/${images[0].id}`), A).expect(204);
    expect((await ctx.db.collection('media_assets').findOne({ filename: stored[0].filename }))!.deletedAt).toBeInstanceOf(Date);

    await as(request(ctx.http).delete(`/api/posts/${postId}`), A).expect(204);
    const second = (await ctx.db.collection('media_assets').findOne({ filename: stored[1].filename }))!;
    expect(second.deletedAt).toBeInstanceOf(Date);
    expect(existsSync(join(ctx.uploadsDir, stored[1].filename))).toBe(false);
  });

  // ---------------------------------------------------------------- module boundaries
  it('MA11 MediaLookupModule works on its own (no controllers) and nothing it imports comes from hotels/, hotel-bookings/ or rooms/', async () => {
    // Only the existing database connection + MediaLookupModule: no MediaModule, no controllers.
    class ConnectionModule {}
    Global()(ConnectionModule);
    Module({ providers: [{ provide: getConnectionToken(), useValue: ctx.db }], exports: [getConnectionToken()] })(ConnectionModule);
    const moduleRef = await Test.createTestingModule({ imports: [ConnectionModule, MediaLookupModule] }).compile();
    expect(moduleRef.get(MediaLookupModule)).toBeDefined();
    const own = moduleRef.get(MediaLookupService);
    const id = await uploadOne(A);
    expect((await own.resolveOwned([id], actor(A)))[0].id).toBe(id);
    await moduleRef.close();

    // Follow every relative import from media-lookup.module.ts.
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const [, spec] of readFileSync(file, 'utf8').matchAll(/from '(\.[^']+)'/g)) {
        visit(resolve(dirname(file), spec) + '.ts');
      }
    };
    visit(join(SRC, 'media/lookup/media-lookup.module.ts'));
    const files = [...seen].map((f) => f.slice(SRC.length + 1).replace(/\\/g, '/'));
    expect(files.sort()).toEqual(['media/lookup/media-lookup.module.ts', 'media/lookup/media-lookup.service.ts', 'media/schemas/media-asset.schema.ts']);
    expect(files.some((f) => /^(hotels|hotel-bookings|rooms)\//.test(f))).toBe(false);
  });
});
