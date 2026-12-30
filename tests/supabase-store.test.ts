import { afterEach, describe, expect, it, vi } from 'vitest';
import { loginOrRegisterCloudAccount } from '../server/cloudAccounts';
import { readLedgerStore, writeLedgerStore } from '../server/ledgerStore';
import { readMangaStore, writeMangaStore } from '../server/mangaStore';
import { readUserStateStore, writeUserStateStore } from '../server/userStateStore';
import { readFollowedAuthorsWithMeta, writeFollowedAuthors } from '../server/authorNews';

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

  it('rejects manga ledger reads with SupabaseUpstreamError (502) instead of falling back to disk', async () => {
    configureSupabase();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('temporarily unavailable', { status: 503 })));

    await expect(readMangaStore('user-manga-read'))
      .rejects.toMatchObject({ status: 502, name: 'SupabaseUpstreamError' });
  });

  it('rejects manga ledger writes with SupabaseUpstreamError (503) on network failure', async () => {
    configureSupabase();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connection reset')));

    await expect(writeMangaStore([], undefined, 'user-manga-write'))
      .rejects.toMatchObject({ status: 503, name: 'SupabaseUpstreamError' });
  });

  it('rejects user state reads with SupabaseUpstreamError (502) instead of falling back to disk', async () => {
    configureSupabase();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('temporarily unavailable', { status: 503 })));

    await expect(readUserStateStore('user-state-read'))
      .rejects.toMatchObject({ status: 502, name: 'SupabaseUpstreamError' });
  });

  it('rejects user state writes with SupabaseUpstreamError (503) on network failure', async () => {
    configureSupabase();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connection reset')));

    await expect(writeUserStateStore({}, undefined, 'user-state-write'))
      .rejects.toMatchObject({ status: 503, name: 'SupabaseUpstreamError' });
  });

  it('rejects followed authors reads with SupabaseUpstreamError (502) instead of falling back to disk', async () => {
    configureSupabase();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('temporarily unavailable', { status: 503 })));

    await expect(readFollowedAuthorsWithMeta('user-authors-read'))
      .rejects.toMatchObject({ status: 502, name: 'SupabaseUpstreamError' });
  });

  it('rejects followed authors writes with SupabaseUpstreamError (503) on network failure', async () => {
    configureSupabase();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connection reset')));

    await expect(writeFollowedAuthors([], 'user-authors-write'))
      .rejects.toMatchObject({ status: 503, name: 'SupabaseUpstreamError' });
  });
});
