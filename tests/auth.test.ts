import { describe, expect, it } from 'vitest';
import { createSessionToken, hashUserId, verifySessionToken } from '../server/auth';
import { hashPassword, verifyPassword } from '../server/cloudAccounts';
import { getLedgerFilePath } from '../server/ledgerStore';

describe('Cloud Save auth session tokens, password hashing & per-account ledger isolation', () => {
  it('keeps session signing independent from the public Google client ID', () => {
    const prior = {
      NODE_ENV: process.env.NODE_ENV,
      SESSION_SECRET: process.env.SESSION_SECRET,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    };
    try {
      process.env.NODE_ENV = 'test';
      delete process.env.SESSION_SECRET;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      process.env.GOOGLE_CLIENT_ID = 'public-client-one.apps.googleusercontent.com';
      const token = createSessionToken({
        sub: 'stable-user',
        email: 'stable@example.com',
        name: 'Stable User',
        picture: null,
      });

      process.env.GOOGLE_CLIENT_ID = 'public-client-two.apps.googleusercontent.com';
      expect(verifySessionToken(token)).toMatchObject({ sub: 'stable-user' });
    } finally {
      for (const [key, value] of Object.entries(prior)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it('signs and verifies a session token and rejects tampered tokens', () => {
    const token = createSessionToken({
      sub: 'google-user-12345',
      email: 'user@example.com',
      name: 'Test User',
      picture: null,
    });
    const verified = verifySessionToken(token);
    expect(verified).toMatchObject({
      sub: 'google-user-12345',
      email: 'user@example.com',
      name: 'Test User',
    });

    expect(verifySessionToken(token + 'x')).toBeNull();
    expect(verifySessionToken('invalid.token')).toBeNull();
  });

  it('hashes and verifies cloud account passwords securely with scrypt', () => {
    const { salt, hash } = hashPassword('my-secret-pass');
    expect(verifyPassword('my-secret-pass', salt, hash)).toBe(true);
    expect(verifyPassword('wrong-password', salt, hash)).toBe(false);
  });

  it('isolates ledger storage paths per user ID', () => {
    const pathA = getLedgerFilePath('sub-user-A');
    const pathB = getLedgerFilePath('sub-user-B');
    const defaultPath = getLedgerFilePath(null);

    expect(pathA).not.toBe(pathB);
    expect(pathA).not.toBe(defaultPath);
    expect(pathA).toContain(`u_${hashUserId('sub-user-A')}.json`);
    expect(pathB).toContain(`u_${hashUserId('sub-user-B')}.json`);
  });
});
