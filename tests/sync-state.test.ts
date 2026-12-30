import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { Server } from 'http';
import { createApp } from '../server/app';
import { sanitizeUserSyncState } from '../server/userStateStore';
import { decideHydrationAction } from '../src/lib/syncPolicy';
import { filterIgnoredStremioDiff } from '../src/services/stremioSync';

let server: Server;
let base = '';
let tempDir = '';
const priorEnv: Record<string, string | undefined> = {};
const ENV_KEYS = [
  'NODE_ENV',
  'PUBLIC_EDITION',
  'LEDGER_DATA_PATH',
  'GEMINI_API_KEY',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_KEY',
  'SUPABASE_ANON_KEY',
] as const;

beforeAll(async () => {
  for (const key of ENV_KEYS) {
    priorEnv[key] = process.env[key];
  }
  process.env.NODE_ENV = 'production';
  process.env.PUBLIC_EDITION = 'false';
  delete process.env.GEMINI_API_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_KEY;
  delete process.env.SUPABASE_ANON_KEY;
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sync-state-test-'));
  process.env.LEDGER_DATA_PATH = path.join(tempDir, 'ledger.json');
  const app = await createApp();
  await new Promise<void>(resolve => {
    server = app.listen(0, () => resolve());
  });
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
});

afterAll(async () => {
  for (const key of ENV_KEYS) {
    const value = priorEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await fs.rm(tempDir, { recursive: true, force: true });
  await new Promise<void>(resolve => server.close(() => resolve()));
});

describe('decideHydrationAction cross-device policy', () => {
  it('always prefers server on fresh device / account switch when server has a record', () => {
    expect(
      decideHydrationAction({
        authUserId: 'user-a',
        lastSyncedUserId: null,
        serverHasRecord: true,
        serverUpdatedAt: '2026-12-20T00:00:00.000Z',
        localUpdatedAt: '2026-12-25T00:00:00.000Z',
        localHasContent: true,
        localDirty: true,
      })
    ).toBe('use-server');

    expect(
      decideHydrationAction({
        authUserId: 'user-b',
        lastSyncedUserId: 'user-a',
        serverHasRecord: true,
        serverUpdatedAt: '2026-12-20T00:00:00.000Z',
        localUpdatedAt: '2026-12-26T00:00:00.000Z',
        localHasContent: true,
        localDirty: false,
      })
    ).toBe('use-server');
  });

  it('uses server record when cloud list was intentionally emptied and local is not dirty', () => {
    expect(
      decideHydrationAction({
        authUserId: 'user-a',
        lastSyncedUserId: 'user-a',
        serverHasRecord: true,
        serverUpdatedAt: '2026-12-27T12:00:00.000Z',
        localUpdatedAt: '2026-12-27T11:00:00.000Z',
        localHasContent: true,
        localDirty: false,
      })
    ).toBe('use-server');
  });

  it('pushes newer offline dirty local edits on the same account and device', () => {
    expect(
      decideHydrationAction({
        authUserId: 'user-a',
        lastSyncedUserId: 'user-a',
        serverHasRecord: true,
        serverUpdatedAt: '2026-12-27T10:00:00.000Z',
        localUpdatedAt: '2026-12-27T11:00:00.000Z',
        localHasContent: true,
        localDirty: true,
      })
    ).toBe('push-local');
  });

  it('prefers newer server update over older dirty local edit', () => {
    expect(
      decideHydrationAction({
        authUserId: 'user-a',
        lastSyncedUserId: 'user-a',
        serverHasRecord: true,
        serverUpdatedAt: '2026-12-27T12:00:00.000Z',
        localUpdatedAt: '2026-12-27T11:00:00.000Z',
        localHasContent: true,
        localDirty: true,
      })
    ).toBe('use-server');
  });

  it('returns noop when timestamps match and local is clean so focus refresh never re-hydrates unnecessarily', () => {
    expect(
      decideHydrationAction({
        authUserId: 'user-a',
        lastSyncedUserId: 'user-a',
        serverHasRecord: true,
        serverUpdatedAt: '2026-12-27T12:00:00.000Z',
        localUpdatedAt: '2026-12-27T12:00:00.000Z',
        localHasContent: true,
        localDirty: false,
      })
    ).toBe('noop');
  });

  it('keeps local dirty dismissed/ignored updates over older server state', () => {
    expect(
      decideHydrationAction({
        authUserId: 'user-a',
        lastSyncedUserId: 'user-a',
        serverHasRecord: true,
        serverUpdatedAt: '2026-12-27T11:59:59.000Z',
        localUpdatedAt: '2026-12-27T12:00:00.000Z',
        localHasContent: true,
        localDirty: true,
      })
    ).toBe('push-local');
  });

  it('pushes local content for brand-new account with no server record, otherwise noop', () => {
    expect(
      decideHydrationAction({
        authUserId: 'new-user',
        lastSyncedUserId: null,
        serverHasRecord: false,
        serverUpdatedAt: null,
        localUpdatedAt: null,
        localHasContent: true,
        localDirty: false,
      })
    ).toBe('push-local');

    expect(
      decideHydrationAction({
        authUserId: 'new-user',
        lastSyncedUserId: null,
        serverHasRecord: false,
        serverUpdatedAt: null,
        localUpdatedAt: null,
        localHasContent: false,
        localDirty: false,
      })
    ).toBe('noop');
  });
});

describe('sanitizeUserSyncState secret-stripping boundary', () => {
  it('strips secret keys and forbidden tokens while keeping valid user sync fields', () => {
    const dirty = {
      schemaVersion: 1,
      stremio_session_auth_key_v1: 'SUPER_SECRET_KEY',
      authKey: 'ANOTHER_SECRET',
      geminiApiKey: 'AIzaSyFakeKey',
      password: 'hunter2',
      token: 'jwt-secret',
      secret: 'top-secret',
      deletedTitles: ['Old Anime', 'stremio_session_auth_key_v1', 'gemini_token_leak'],
      pinnedAnimeIds: [12, 5, -1, 0, 12, 'bad'],
      pinnedMangaIds: [3, 9, 3],
      stremioIgnored: {
        newAnilistIds: [101, 102, 101, -4],
        newStremioIds: ['tt12345', 'api_key_nope'],
        updatesByAnimeId: { '1': 12, bad: 5, '2': -3 },
      },
      stremioDismissedFingerprint: 'u:1:12|a:101:3',
      stremioManualLinks: {
        tt999999: { animeId: 7, anilistId: 700, animeName: 'Test Show', updatedAt: '2026-12-27T00:00:00.000Z' },
        auth_key_leak: { animeId: 9, updatedAt: '2026-12-27T00:00:00.000Z' },
      },
      lastSeasonCheckAt: '2026-12-27T08:00:00.000Z',
      preferences: {
        activeSection: 'manga',
        viewMode: 'compact',
        sortBy: 'rating',
        mangaViewMode: 'cards',
        mangaSortBy: 'chapters',
        trackingCollapsed: true,
        aiProvider: 'local',
        notificationsWanted: true,
        geminiApiKey: 'SHOULD_DROP',
        stremio_session_auth_key_v1: 'SHOULD_DROP',
      },
    };

    const clean = sanitizeUserSyncState(dirty, '2026-12-27T10:00:00.000Z');
    const serialized = JSON.stringify(clean);

    expect(serialized).not.toContain('SUPER_SECRET_KEY');
    expect(serialized).not.toContain('ANOTHER_SECRET');
    expect(serialized).not.toContain('AIzaSyFakeKey');
    expect(serialized).not.toContain('hunter2');
    expect(serialized).not.toContain('jwt-secret');
    expect(serialized).not.toContain('top-secret');
    expect(serialized).not.toContain('SHOULD_DROP');
    expect(serialized).not.toContain('auth_key_leak');
    expect(serialized).not.toContain('api_key_nope');

    expect(clean.deletedTitles).toEqual(['old anime']);
    expect(clean.pinnedAnimeIds).toEqual([12, 5]);
    expect(clean.pinnedMangaIds).toEqual([3, 9]);
    expect(clean.stremioIgnored).toEqual({
      newAnilistIds: [101, 102],
      newStremioIds: ['tt12345'],
      updatesByAnimeId: { '1': 12 },
    });
    expect(clean.stremioManualLinks.tt999999?.animeId).toBe(7);
    expect(clean.preferences).toEqual({
      activeSection: 'manga',
      viewMode: 'compact',
      sortBy: 'rating',
      mangaViewMode: 'cards',
      mangaSortBy: 'chapters',
      trackingCollapsed: true,
      aiProvider: 'local',
      notificationsWanted: true,
    });
  });
});

describe('/api/user-state and /api/author-news isolation', () => {
  it('persists sanitized user state without leaking secrets or touching ledger/manga/author stores', async () => {
    const initial = await fetch(`${base}/api/user-state`);
    expect(initial.status).toBe(200);
    expect(await initial.json()).toEqual({ state: null, updatedAt: null });

    const putRes = await fetch(`${base}/api/user-state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updatedAt: '2026-12-27T12:00:00.000Z',
        state: {
          pinnedAnimeIds: [1, 42],
          pinnedMangaIds: [8],
          deletedTitles: ['removed title'],
          stremio_session_auth_key_v1: 'LEAKED_STREMIO_KEY',
          geminiApiKey: 'LEAKED_GEMINI_KEY',
          preferences: {
            viewMode: 'compact',
            aiProvider: 'local',
          },
        },
      }),
    });
    expect(putRes.status).toBe(200);
    const putJson = await putRes.json();
    expect(putJson.ok).toBe(true);
    expect(JSON.stringify(putJson)).not.toContain('LEAKED_STREMIO_KEY');
    expect(JSON.stringify(putJson)).not.toContain('LEAKED_GEMINI_KEY');
    expect(putJson.state.pinnedAnimeIds).toEqual([1, 42]);

    const after = await fetch(`${base}/api/user-state`);
    const afterJson = await after.json();
    expect(afterJson.state.pinnedMangaIds).toEqual([8]);
    expect(afterJson.state.preferences).toEqual({ viewMode: 'compact', aiProvider: 'local' });
    expect(JSON.stringify(afterJson)).not.toContain('LEAKED_STREMIO_KEY');
    expect(JSON.stringify(afterJson)).not.toContain('LEAKED_GEMINI_KEY');

    // Other stores remain untouched
    const ledgerRes = await (await fetch(`${base}/api/ledger`)).json();
    const mangaRes = await (await fetch(`${base}/api/manga-ledger`)).json();
    expect(ledgerRes).toEqual({ animeList: null, updatedAt: null });
    expect(mangaRes).toEqual({ mangaList: null, updatedAt: null });
  });

  it('tracks authorsUpdatedAt and hasAuthorsRecord even after emptying followed authors', async () => {
    const bulkRes = await fetch(`${base}/api/author-news`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        replace: true,
        updatedAt: '2026-12-27T12:05:00.000Z',
        authors: [{ id: 'a1', name_en: 'Eiichiro Oda', name_jp: '尾田栄一郎' }],
      }),
    });
    expect(bulkRes.status).toBe(200);
    const bulkJson = await bulkRes.json();
    expect(bulkJson.authors).toHaveLength(1);
    expect(bulkJson.authorsUpdatedAt).toBe('2026-12-27T12:05:00.000Z');

    const delRes = await fetch(`${base}/api/author-news/a1`, { method: 'DELETE' });
    expect(delRes.status).toBe(200);
    const delJson = await delRes.json();
    expect(delJson.ok).toBe(true);
    expect(delJson.authors).toEqual([]);
    expect(typeof delJson.authorsUpdatedAt).toBe('string');

    const getRes = await fetch(`${base}/api/author-news`);
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.authors).toEqual([]);
    expect(getJson.hasAuthorsRecord).toBe(true);
    expect(typeof getJson.authorsUpdatedAt).toBe('string');
  });

  it('preserves dismissed fingerprint and excluded-part ignore entries in newStremioIds', async () => {
    const putRes = await fetch(`${base}/api/user-state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updatedAt: '2026-12-29T12:00:00.000Z',
        state: {
          stremioDismissedFingerprint: 'p:20:171627:1,u:153:24|',
          stremioIgnored: {
            newAnilistIds: [],
            newStremioIds: ['part:20:171627:1'],
            updatesByAnimeId: { '153': 24 },
          },
        },
      }),
    });
    expect(putRes.status).toBe(200);
    const saved = await (await fetch(`${base}/api/user-state`)).json();
    expect(saved.state.stremioDismissedFingerprint).toBe('p:20:171627:1,u:153:24|');
    expect(saved.state.stremioIgnored.newStremioIds).toContain('part:20:171627:1');
    expect(saved.state.stremioIgnored.updatesByAnimeId['153']).toBe(24);

    // Excluded-part proposal should be suppressed using persisted newStremioIds entry
    const filtered = filterIgnoredStremioDiff(
      {
        proposals: [
          {
            animeId: 20,
            animeName: 'Chainsaw Man',
            animeNameEn: 'Chainsaw Man',
            poster: null,
            stremioId: 'anilist:171627',
            stremioName: 'Reze Arc',
            currentWatched: 12,
            proposedWatched: 12,
            deltaEpisodes: 0,
            totalEpisodes: 12,
            currentStatus: 'done',
            proposedStatus: 'done',
            lastWatched: null,
            targetSeasonAnilistId: 171627,
            targetSeasonWatched: 1,
            isExcludedPartUpdate: true,
          },
        ],
        newAnimeProposals: [],
        unchangedMatchedCount: 0,
        unmatchedWatched: [],
      },
      saved.state.stremioIgnored
    );
    expect(filtered.proposals).toHaveLength(0);

    // Dirty local state after Apply must never be overwritten by an older server snapshot on focus refresh
    expect(
      decideHydrationAction({
        authUserId: 'u1',
        lastSyncedUserId: 'u1',
        serverHasRecord: true,
        serverUpdatedAt: '2026-12-29T12:00:00.000Z',
        localUpdatedAt: '2026-12-29T12:01:00.000Z',
        localHasContent: true,
        localDirty: true,
      })
    ).toBe('push-local');
  });

  it('returns 401 on GET/PUT /api/user-state when PUBLIC_EDITION=true without auth', async () => {
    process.env.PUBLIC_EDITION = 'true';
    try {
      expect((await fetch(`${base}/api/user-state`)).status).toBe(401);
      expect(
        (
          await fetch(`${base}/api/user-state`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ state: {} }),
          })
        ).status
      ).toBe(401);
    } finally {
      process.env.PUBLIC_EDITION = 'false';
    }
  });
});
