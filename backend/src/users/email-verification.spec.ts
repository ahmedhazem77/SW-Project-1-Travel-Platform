import { BadRequestException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Model } from 'mongoose';
import { User, UserSchema } from './user.schema';
import { UsersService } from './users.service';

describe('UsersService email verification (ACC-02, real MongoDB)', () => {
  let mongod: MongoMemoryServer;
  let model: Model<User>;
  let service: UsersService;
  const future = () => new Date(Date.now() + 3600000);
  const make = (email: string, extra = {}) =>
    service.create({ name: 'A', email, password: 'Passw0rd1', ...extra });

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri(), { dbName: 'email-verification' });
    model = mongoose.model<User>(User.name, UserSchema);
    await model.init();
    service = new UsersService(model as never, {} as never, {} as never);
  });
  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });
  beforeEach(() => model.deleteMany({}));

  it('creates self-registered users unverified and others verified', async () => {
    const pending = await make('p@x.com', {
      emailVerification: { tokenHash: 'h1', expiresAt: future() },
    });
    const normal = await make('n@x.com');
    expect(pending.emailVerified).toBe(false);
    expect(normal.emailVerified).toBe(true);
    expect(pending.toJSON()).not.toHaveProperty('emailVerificationTokenHash');
  });

  it('treats documents without the field (existing users) as verified', async () => {
    await model.collection.insertOne({ name: 'old', email: 'old@x.com' });
    const old = await service.findByEmail('old@x.com');
    expect(old!.emailVerified).toBe(true);
  });

  it('verifies once with a valid token, then rejects reuse', async () => {
    await make('p@x.com', {
      emailVerification: { tokenHash: 'h1', expiresAt: future() },
    });
    const user = await service.verifyEmail('h1');
    expect(user.emailVerified).toBe(true);
    const raw = await model.collection.findOne({ email: 'p@x.com' });
    expect(raw).not.toHaveProperty('emailVerificationTokenHash');
    await expect(service.verifyEmail('h1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects expired and garbage tokens and leaves the user unverified', async () => {
    await make('p@x.com', {
      emailVerification: {
        tokenHash: 'h2',
        expiresAt: new Date(Date.now() - 1),
      },
    });
    await expect(service.verifyEmail('h2')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.verifyEmail('nope')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect((await service.findByEmail('p@x.com'))!.emailVerified).toBe(false);
  });
});
