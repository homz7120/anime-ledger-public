import { describe, expect, it } from 'vitest';
import { createSessionToken, hashUserId, verifySessionToken } from '../server/auth';
import { hashPassword, verifyPassword } from '../server/cloudAccounts';
import { getLedgerFilePath } from '../server/ledgerStore';

describe('Cloud Save auth session tokens, password hashing & per-account ledger isolation', () => {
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
