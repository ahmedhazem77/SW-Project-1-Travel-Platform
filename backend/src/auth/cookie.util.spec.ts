import { describe, it, expect, jest } from '@jest/globals';
import type { Response } from 'express';
import { setAuthCookies, clearAuthCookies } from './cookie.util';

describe('Authentication cookie security (ACC-19)', () => {
  it.each([['production', 'false', true], ['development', 'false', false], ['development', 'true', true]] as const)(
    'uses secure cookie policy in %s with COOKIE_SECURE=%s', (environment, flag, secure) => {
      const previousNode = process.env.NODE_ENV;
      const previousSecure = process.env.COOKIE_SECURE;
      try {
        process.env.NODE_ENV = environment;
        process.env.COOKIE_SECURE = flag;
        const cookie = jest.fn();
        const clearCookie = jest.fn();
        const res = { cookie, clearCookie } as unknown as Response;
        setAuthCookies(res, 'access', 'refresh');
        clearAuthCookies(res);
        for (const [name, path] of [['access_token', '/'], ['refresh_token', '/api/auth']]) {
          expect(cookie).toHaveBeenCalledWith(name, expect.any(String), expect.objectContaining({ httpOnly: true, secure, sameSite: 'lax', path }));
          expect(clearCookie).toHaveBeenCalledWith(name, expect.objectContaining({ httpOnly: true, secure, sameSite: 'lax', path }));
        }
      } finally {
        if (previousNode === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousNode;
        if (previousSecure === undefined) delete process.env.COOKIE_SECURE; else process.env.COOKIE_SECURE = previousSecure;
      }
    },
  );
});
