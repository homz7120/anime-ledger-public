import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { Server } from 'http';
import { createApp } from '../server/app';
import {
  buildGoogleNewsRssUrl,
  canonicalizeNewsUrl,
  filterAndDeduplicateNews,
  matchesAuthorStrict,
  parseRssXml,
} from '../server/authorNews';
import type { FollowedAuthor } from '../src/types';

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
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'author-news-test-'));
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

describe('Author news RSS parser, strict filter, and deduplication', () => {
  it('builds the restricted Google News RSS query URL', () => {
    const url = buildGoogleNewsRssUrl({ name_en: 'Eiichiro Oda', name_jp: '尾田栄一郎' });
    const parsed = new URL(url);
    expect(parsed.origin).toBe('https://news.google.com');
    expect(parsed.pathname).toBe('/rss/search');
    const q = parsed.searchParams.get('q') || '';
    expect(q).toBe('("Eiichiro Oda" OR "尾田栄一郎") (manga OR anime OR fanbook OR new OR announces) when:30d');
  });

  it('parses RSS XML items and decodes CDATA and HTML entities', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title><![CDATA[Eiichiro Oda &amp; One Piece Fanbook Announced]]></title>
          <link>https://www.animenewsnetwork.com/news/2026-12-20/test-1?utm_source=rss&amp;utm_medium=feed#top</link>
          <description><![CDATA[<p>Creator <b>Eiichiro Oda</b> announces a new manga fanbook.</p>]]></description>
          <pubDate>Sun, 20 Dec 2026 10:00:00 GMT</pubDate>
        </item>
      </channel></rss>`;
    const items = parseRssXml(xml, 'Anime News Network');
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Eiichiro Oda & One Piece Fanbook Announced');
    expect(items[0].snippet).toBe('Creator Eiichiro Oda announces a new manga fanbook.');
    expect(items[0].publishedAt).toBe('2026-12-20T10:00:00.000Z');
  });

  it('strictly keeps only exact full English or Japanese author names', () => {
    const oda = { name_en: 'Eiichiro Oda', name_jp: '尾田 栄一郎' };
    expect(matchesAuthorStrict(oda, 'Interview with Eiichiro Oda about manga', '')).toBe(true);
    expect(matchesAuthorStrict(oda, '新作発表', '尾田栄一郎が新しいファンブックを発表')).toBe(true);
    expect(matchesAuthorStrict(oda, 'Kodansha releases new volume', 'Publisher Oda update')).toBe(false);
    expect(matchesAuthorStrict(oda, 'Eiichiro talks about anime', 'No surname mentioned')).toBe(false);
    expect(matchesAuthorStrict(oda, 'Random anime announcement', 'Nothing relevant here')).toBe(false);
  });

  it('canonicalizes URLs, deduplicates while merging matchedAuthors, and sorts newest first', () => {
    const authors: FollowedAuthor[] = [
      { id: 'a1', name_en: 'Eiichiro Oda', name_jp: '尾田栄一郎', anilist_staff_id: 1, created_at: '2026-12-01T00:00:00.000Z' },
      { id: 'a2', name_en: 'Tatsuki Fujimoto', name_jp: '藤本タツキ', anilist_staff_id: 2, created_at: '2026-12-01T00:00:00.000Z' },
    ];
    const urlA = canonicalizeNewsUrl('https://example.com/news/story/?utm_source=x&fbclid=123#section');
    expect(urlA).toBe('https://example.com/news/story');

    const raw = [
      {
        title: 'Eiichiro Oda and Tatsuki Fujimoto special talk',
        url: 'https://example.com/news/shared?utm_source=ann',
        source: 'Anime News Network' as const,
        publishedAt: '2026-12-18T12:00:00.000Z',
        snippet: 'Joint interview.',
      },
      {
        title: 'Eiichiro Oda and Tatsuki Fujimoto special talk (duplicate)',
        url: 'https://example.com/news/shared/?utm_medium=cr#top',
        source: 'Crunchyroll News' as const,
        publishedAt: '2026-12-18T12:00:00.000Z',
        snippet: 'Joint interview.',
      },
      {
        title: 'Tatsuki Fujimoto announces new one-shot',
        url: 'https://example.com/news/newer',
        source: 'Google News' as const,
        publishedAt: '2026-12-22T09:00:00.000Z',
        snippet: 'Releases next month.',
      },
      {
        title: 'Unrelated anime news',
        url: 'https://example.com/news/unrelated',
        source: 'Anime News Network' as const,
        publishedAt: '2026-12-25T09:00:00.000Z',
        snippet: 'No author match.',
      },
    ];

    const result = filterAndDeduplicateNews(raw, authors);
    expect(result).toHaveLength(2);
    expect(result[0].url).toBe('https://example.com/news/newer');
    expect(result[1].url).toBe('https://example.com/news/shared');
    expect(result[1].matchedAuthors.map(a => a.id).sort()).toEqual(['a1', 'a2']);
  });
});

describe('/api/author-news isolation', () => {
  it('manages followed authors without altering /api/ledger or /api/manga-ledger', async () => {
    await fetch(`${base}/api/ledger`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ animeList: [{ id: 1, name: 'Keep Anime' }], updatedAt: '2026-12-20T00:00:00.000Z' }),
    });
    await fetch(`${base}/api/manga-ledger`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mangaList: [{ id: 1, name: 'Keep Manga' }], updatedAt: '2026-12-20T00:00:00.000Z' }),
    });

    const initial = await fetch(`${base}/api/author-news`);
    expect(initial.status).toBe(200);
    expect(await initial.json()).toMatchObject({ authors: [], items: [] });

    const createdRes = await fetch(`${base}/api/author-news`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name_en: 'Tatsuki Fujimoto', name_jp: '藤本タツキ', anilist_staff_id: 12345 }),
    });
    expect(createdRes.status).toBe(200);
    const createdBody = await createdRes.json();
    expect(createdBody.authors).toHaveLength(1);
    const authorId = createdBody.author.id;

    const delRes = await fetch(`${base}/api/author-news/${encodeURIComponent(authorId)}`, {
      method: 'DELETE',
    });
    expect(delRes.status).toBe(200);
    expect((await delRes.json()).authors).toHaveLength(0);

    // Confirm anime & manga ledgers untouched
    expect((await (await fetch(`${base}/api/ledger`)).json()).animeList).toEqual([{ id: 1, name: 'Keep Anime' }]);
    expect((await (await fetch(`${base}/api/manga-ledger`)).json()).mangaList).toEqual([{ id: 1, name: 'Keep Manga' }]);
  });

  it('returns 401 on GET/POST/DELETE /api/author-news when PUBLIC_EDITION=true without auth', async () => {
    process.env.PUBLIC_EDITION = 'true';
    try {
      expect((await fetch(`${base}/api/author-news`)).status).toBe(401);
      expect(
        (
          await fetch(`${base}/api/author-news`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name_en: 'Eiichiro Oda' }),
          })
        ).status
      ).toBe(401);
      expect((await fetch(`${base}/api/author-news/a1`, { method: 'DELETE' })).status).toBe(401);
      expect((await fetch(`${base}/api/author-news?id=a1`, { method: 'DELETE' })).status).toBe(401);
    } finally {
      process.env.PUBLIC_EDITION = 'false';
    }
  });
});
