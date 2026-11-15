/**
 * The TEMP test-header guard must never run in production: with
 * NODE_ENV=production the app refuses to start.
 */
import {
  assertTestAuthAllowed,
  TEST_AUTH_IN_PRODUCTION_MESSAGE,
} from '../../src/common/auth-placeholders';
import { createTestApp } from './helpers';

describe('TEMP test-header guard: production safety (e2e)', () => {
  const original = process.env.NODE_ENV;
  afterEach(() => {
    if (original === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = original;
  });

  it.each(['production', 'Production', ' production '])('G1 NODE_ENV=%j -> throws the clear message', (env) => {
    expect(() => assertTestAuthAllowed({ NODE_ENV: env })).toThrow(TEST_AUTH_IN_PRODUCTION_MESSAGE);
  });

  it.each([undefined, 'development', 'test', ''])('G2 NODE_ENV=%j -> allowed', (env) => {
    expect(() => assertTestAuthAllowed({ NODE_ENV: env })).not.toThrow();
  });

  it('G3 the app refuses to start with NODE_ENV=production', async () => {
    process.env.NODE_ENV = 'production';
    await expect(createTestApp()).rejects.toThrow(TEST_AUTH_IN_PRODUCTION_MESSAGE);
  });

  it('G4 the app starts normally outside production', async () => {
    process.env.NODE_ENV = 'test';
    const ctx = await createTestApp();
    await ctx.close();
  });
});
