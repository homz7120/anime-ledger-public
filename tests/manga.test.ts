import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { Server } from 'http';
import { createApp } from '../server/app';
import { inferGenreCategory } from '../src/data/constants';
import { INITIAL_ANIME_DATA } from '../src/data/initialAnime';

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
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manga-ledger-test-'));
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

describe('Manga Ledger API isolation', () => {
  it('stores and retrieves /api/manga-ledger without affecting /api/ledger', async () => {
    const animeSample = [{ id: 1, name: 'Test Anime', watchedEps: 3, episodes: 12 }];
    const mangaSample = [
      {
        id: 1,
        name: 'Berserk',
        nameEn: 'Berserk',
        status: 'watching',
        category: 'fantasy',
        chapters: 0,
        readChapters: 364,
        rating: null,
        synopsis: 'Dark fantasy manga',
      },
    ];

    const animePut = await fetch(`${base}/api/ledger`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ animeList: animeSample, updatedAt: '2026-12-20T00:00:00.000Z' }),
    });
    expect(animePut.status).toBe(200);

    const initialManga = await fetch(`${base}/api/manga-ledger`);
    expect(initialManga.status).toBe(200);
    expect(await initialManga.json()).toEqual({ mangaList: null, updatedAt: null });

    const mangaPut = await fetch(`${base}/api/manga-ledger`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mangaList: mangaSample, updatedAt: '2026-12-21T00:00:00.000Z' }),
    });
    expect(mangaPut.status).toBe(200);
    expect(await mangaPut.json()).toMatchObject({ ok: true, count: 1 });

    const afterManga = await fetch(`${base}/api/manga-ledger`);
    expect(afterManga.status).toBe(200);
    expect(await afterManga.json()).toEqual({
      mangaList: mangaSample,
      updatedAt: '2026-12-21T00:00:00.000Z',
    });

    // Existing anime ledger remains untouched
    const afterAnime = await fetch(`${base}/api/ledger`);
    expect(afterAnime.status).toBe(200);
    expect(await afterAnime.json()).toEqual({
      animeList: animeSample,
      updatedAt: '2026-12-20T00:00:00.000Z',
    });
  });

  it('rejects /api/manga-ledger PUT when mangaList is not an array', async () => {
    const res = await fetch(`${base}/api/manga-ledger`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mangaList: 'not-an-array' }),
    });
    expect(res.status).toBe(400);
  });

  it('enforces authentication on /api/manga-ledger under PUBLIC_EDITION=true', async () => {
    process.env.PUBLIC_EDITION = 'true';
    try {
      const unauthGet = await fetch(`${base}/api/manga-ledger`);
      expect(unauthGet.status).toBe(401);

      const unauthPut = await fetch(`${base}/api/manga-ledger`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mangaList: [] }),
      });
      expect(unauthPut.status).toBe(401);

      const registerRes = await fetch(`${base}/api/auth/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'manga-auth@example.test',
          password: 'valid-pass-123',
          name: 'Manga User',
          mode: 'register',
        }),
      });
      expect(registerRes.status).toBe(200);
      const setCookie = registerRes.headers.get('set-cookie');
      expect(setCookie).toBeTruthy();
      const cookiePair = setCookie!.split(';')[0];

      const userManga = [
        {
          id: 10,
          name: 'Vagabond',
          nameEn: 'Vagabond',
          status: 'watching',
          category: 'action',
          chapters: 327,
          readChapters: 50,
          rating: 9.5,
          synopsis: 'Samurai story',
        },
      ];

      const authPut = await fetch(`${base}/api/manga-ledger`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookiePair },
        body: JSON.stringify({ mangaList: userManga, updatedAt: '2026-12-22T00:00:00.000Z' }),
      });
      expect(authPut.status).toBe(200);
      expect(await authPut.json()).toMatchObject({ ok: true, count: 1 });

      const authGet = await fetch(`${base}/api/manga-ledger`, {
        headers: { Cookie: cookiePair },
      });
      expect(authGet.status).toBe(200);
      expect(await authGet.json()).toEqual({
        mangaList: userManga,
        updatedAt: '2026-12-22T00:00:00.000Z',
      });
    } finally {
      process.env.PUBLIC_EDITION = 'false';
    }
  });
});

describe('Public Edition dynamic Manga categories and empty initial data', () => {
  it('preserves dynamic Manga genres via inferGenreCategory', () => {
    expect(inferGenreCategory(['Sports'])).toBe('sports');
    expect(inferGenreCategory(['Horror'])).toBe('horror');
    expect(inferGenreCategory(['Fantasy'])).toBe('fantasy');
    expect(inferGenreCategory([])).toBe('misc');
  });

  it('keeps INITIAL_ANIME_DATA completely empty', () => {
    expect(INITIAL_ANIME_DATA).toEqual([]);
  });
});
