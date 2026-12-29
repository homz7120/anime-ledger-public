import { afterEach, describe, expect, it, vi } from 'vitest';
import { loginOrRegisterCloudAccount } from '../server/cloudAccounts';
import { readLedgerStore, writeLedgerStore } from '../server/ledgerStore';

const priorEnv: Record<string, string | undefined> = {};

function configureSupabase() {
  for (const key of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY']) {
    priorEnv[key] = process.env[key];
  }
  process.env.SUPABASE_URL = 'https://project.example.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';
  delete process.env.SUPABASE_ANON_KEY;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const [key, value] of Object.entries(priorEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
    delete priorEnv[key];
  }
});

describe('configured Supabase upstream failures', () => {
  it('rejects ledger reads with the upstream HTTP status instead of falling back to disk', async () => {
    configureSupabase();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('temporarily unavailable', { status: 503 })));

    await expect(readLedgerStore('user-read'))
      .rejects.toMatchObject({ status: 502, name: 'SupabaseUpstreamError' });
  });

  it('rejects ledger writes when Supabase is unreachable instead of reporting success', async () => {
    configureSupabase();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connection reset')));

    await expect(writeLedgerStore([], undefined, 'user-write'))
      .rejects.toMatchObject({ status: 503, name: 'SupabaseUpstreamError' });
  });

  it('surfaces account lookup failures instead of treating the user as unregistered', async () => {
    configureSupabase();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('upstream error', { status: 502 })));

    await expect(loginOrRegisterCloudAccount(
      'lookup@example.test',
      'valid-pass-123',
      undefined,
      'login',
    )).rejects.toMatchObject({ status: 502, name: 'SupabaseUpstreamError' });
  });
});
