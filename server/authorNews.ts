/**
 * وحدة معزولة تماماً لتتبع الكتّاب وأخبارهم عبر RSS نظيفة:
 * 1. Anime News Network RSS
 * 2. Crunchyroll News RSS
 * 3. Google News RSS المقيّد باسم الكاتب الإنجليزي/الياباني لآخر 30 يوماً
 *
 * التخزين: مفتاح معزول في Supabase داخل نفس جدول anime_ledgers (authors_u_<hash>)
 * دون لمس سجل الأنمي (u_<hash>) أو سجل المانجا (manga_u_<hash>)، مع حفظ محلي احتياطي وكاش لمدة 6 ساعات.
 */
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { hashUserId } from './auth';
import { getSupabaseConfig } from './cloudAccounts';
import { assertSupabaseOk, parseSupabaseJson, supabaseFetch, SupabaseUpstreamError } from './supabaseFetch';
import type { AuthorNewsItem, FollowedAuthor, StaffSearchResult } from '../src/types';

export const AUTHOR_NEWS_TTL_MS = 6 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8_000;

const ANN_RSS_URLS = [
  'https://www.animenewsnetwork.com/all/rss.xml?ann-edition=us',
  'https://www.animenewsnetwork.com/newsroom/rss.xml',
];

const CRUNCHYROLL_RSS_URLS = [
  'https://cr-news-api-service.prd.crunchyrollsvc.com/v1/en-US/rss',
  'https://www.crunchyroll.com/news/rss',
];

export interface RawRssItem {
  title: string;
  url: string;
  source: AuthorNewsItem['source'];
  publishedAt: string;
  snippet: string;
}

interface CacheEntry {
  signature: string;
  items: AuthorNewsItem[];
  cachedAt: string;
  expiresAt: string;
}

const memoryNewsCache = new Map<string, CacheEntry>();

function getBaseDataDir(): string {
  const custom = process.env.LEDGER_DATA_PATH?.trim();
  return custom ? path.dirname(path.resolve(custom)) : path.join(process.cwd(), 'data');
}

function getAuthorsFilePath(userId?: string | null): string {
  const baseDir = getBaseDataDir();
  if (userId && userId.trim()) {
    return path.join(baseDir, 'ledgers', `authors_u_${hashUserId(userId.trim())}.json`);
  }
  return path.join(baseDir, 'followed-authors.json');
}

function getNewsCacheFilePath(): string {
  return path.join(getBaseDataDir(), 'author-news-cache.json');
}

function normalizeAuthorRecord(raw: any): FollowedAuthor | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawEn = typeof raw.name_en === 'string' ? raw.name_en.trim() : '';
  const rawJp = typeof raw.name_jp === 'string' && raw.name_jp.trim() ? raw.name_jp.trim() : null;
  const nameEn = rawEn || rawJp || '';
  if (!nameEn || nameEn.length < 2) return null;

  const staffIdRaw = raw.anilist_staff_id;
  const anilistStaffId =
    staffIdRaw != null && Number.isFinite(Number(staffIdRaw)) && Number(staffIdRaw) > 0
      ? Math.trunc(Number(staffIdRaw))
      : null;

  const linked = Array.isArray(raw.linked_manga_titles)
    ? Array.from(
        new Set<string>(
          raw.linked_manga_titles
            .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
            .map((t: string) => t.trim().slice(0, 200))
        )
      ).slice(0, 20)
    : undefined;

  const idSeed = `${anilistStaffId ?? ''}|${nameEn.toLowerCase()}|${(rawJp || '').replace(/\s+/g, '')}`;
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 80)
      : `auth_${crypto.createHash('sha256').update(idSeed).digest('hex').slice(0, 12)}`;

  return {
    id,
    name_en: nameEn.slice(0, 150),
    name_jp: rawJp ? rawJp.slice(0, 150) : null,
    anilist_staff_id: anilistStaffId,
    linked_manga_titles: linked && linked.length > 0 ? linked : undefined,
    created_at:
      typeof raw.created_at === 'string' && raw.created_at.trim()
        ? raw.created_at
        : new Date().toISOString(),
  };
}

export async function readFollowedAuthorsWithMeta(userId?: string | null): Promise<{
  authors: FollowedAuthor[];
  updatedAt: string | null;
  hasRecord: boolean;
}> {
  const sb = getSupabaseConfig();
  if (sb && userId && userId.trim()) {
    const key = `authors_u_${hashUserId(userId.trim())}`;
    const res = await supabaseFetch(
      `${sb.url}/rest/v1/anime_ledgers?user_key=eq.${encodeURIComponent(key)}&select=anime_list,updated_at&limit=1`,
      {
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
          Accept: 'application/json',
        },
      }
    );
    await assertSupabaseOk(res, 'followed authors read');
    const rows = await parseSupabaseJson<Array<{ anime_list?: unknown; updated_at?: unknown }>>(
      res,
      'followed authors read'
    );
    if (!Array.isArray(rows)) {
      throw new SupabaseUpstreamError('Supabase followed authors read returned an invalid response.', 502);
    }
    if (rows.length === 0) {
      return { authors: [], updatedAt: null, hasRecord: false };
    }
    if (!Array.isArray(rows[0]?.anime_list)) {
      throw new SupabaseUpstreamError('Supabase followed authors row contains an invalid list.', 502);
    }
    return {
      authors: rows[0].anime_list
        .map(normalizeAuthorRecord)
        .filter((a: FollowedAuthor | null): a is FollowedAuthor => Boolean(a)),
      updatedAt: typeof rows[0].updated_at === 'string' ? rows[0].updated_at : null,
      hasRecord: true,
    };
  }

  const filePath = getAuthorsFilePath(userId);
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.authors) ? parsed.authors : [];
    const updatedAt = typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : null;
    return {
      authors: list
        .map(normalizeAuthorRecord)
        .filter((a: FollowedAuthor | null): a is FollowedAuthor => Boolean(a)),
      updatedAt,
      hasRecord: true,
    };
  } catch (err: any) {
    if (err?.code === 'ENOENT') return { authors: [], updatedAt: null, hasRecord: false };
    throw err;
  }
}

export async function readFollowedAuthors(userId?: string | null): Promise<FollowedAuthor[]> {
  const { authors } = await readFollowedAuthorsWithMeta(userId);
  return authors;
}

export async function writeFollowedAuthors(
  authors: FollowedAuthor[],
  userId?: string | null,
  updatedAt = new Date().toISOString()
): Promise<{ authors: FollowedAuthor[]; updatedAt: string }> {
  const clean = authors
    .map(normalizeAuthorRecord)
    .filter((a: FollowedAuthor | null): a is FollowedAuthor => Boolean(a));
  const safeUpdatedAt = !Number.isNaN(Date.parse(updatedAt)) ? updatedAt : new Date().toISOString();

  const sb = getSupabaseConfig();
  if (sb && userId && userId.trim()) {
    const key = `authors_u_${hashUserId(userId.trim())}`;
    const res = await supabaseFetch(`${sb.url}/rest/v1/anime_ledgers?on_conflict=user_key`, {
      method: 'POST',
      headers: {
        apikey: sb.key,
        Authorization: `Bearer ${sb.key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        user_key: key,
        anime_list: clean,
        updated_at: safeUpdatedAt,
      }),
    });
    await assertSupabaseOk(res, 'followed authors write');
    return { authors: clean, updatedAt: safeUpdatedAt };
  }

  const filePath = getAuthorsFilePath(userId);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const payload = { authors: clean, updatedAt: safeUpdatedAt };
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tempPath, JSON.stringify(payload, null, 2), 'utf-8');
  await fs.rename(tempPath, filePath);
  return { authors: clean, updatedAt: safeUpdatedAt };
}

function sameAuthor(a: FollowedAuthor, b: FollowedAuthor): boolean {
  if (a.anilist_staff_id != null && b.anilist_staff_id != null && a.anilist_staff_id === b.anilist_staff_id) {
    return true;
  }
  if (a.name_en.trim().toLowerCase() === b.name_en.trim().toLowerCase()) return true;
  const jpA = (a.name_jp || '').replace(/\s+/g, '');
  const jpB = (b.name_jp || '').replace(/\s+/g, '');
  if (jpA && jpB && jpA === jpB) return true;
  return false;
}

export async function addFollowedAuthor(
  input: Partial<FollowedAuthor>,
  userId?: string | null
): Promise<{ author: FollowedAuthor; authors: FollowedAuthor[]; authorsUpdatedAt: string }> {
  const candidate = normalizeAuthorRecord(input);
  if (!candidate) {
    throw new Error('يرجى إدخال اسم الكاتب (بالإنجليزية أو اليابانية).');
  }

  const current = await readFollowedAuthors(userId);
  const existingIdx = current.findIndex(a => sameAuthor(a, candidate));
  let savedAuthor: FollowedAuthor;
  let nextList: FollowedAuthor[];

  if (existingIdx >= 0) {
    const existing = current[existingIdx];
    const mergedTitles = Array.from(
      new Set([...(existing.linked_manga_titles || []), ...(candidate.linked_manga_titles || [])])
    ).slice(0, 20);
    savedAuthor = {
      ...existing,
      name_jp: existing.name_jp || candidate.name_jp || null,
      anilist_staff_id: existing.anilist_staff_id ?? candidate.anilist_staff_id ?? null,
      linked_manga_titles: mergedTitles.length > 0 ? mergedTitles : undefined,
    };
    nextList = [...current];
    nextList[existingIdx] = savedAuthor;
  } else {
    savedAuthor = candidate;
    nextList = [candidate, ...current];
  }

  const persisted = await writeFollowedAuthors(nextList, userId);
  await invalidateUserNewsCache(userId);
  return { author: savedAuthor, authors: persisted.authors, authorsUpdatedAt: persisted.updatedAt };
}

export async function syncFollowedAuthorsBulk(
  inputs: unknown[],
  userId?: string | null,
  options: { replace?: boolean; updatedAt?: string } = {}
): Promise<{ authors: FollowedAuthor[]; authorsUpdatedAt: string }> {
  const base = options.replace ? [] : await readFollowedAuthors(userId);
  const merged = [...base];
  for (const raw of inputs) {
    const candidate = normalizeAuthorRecord(raw);
    if (!candidate) continue;
    const idx = merged.findIndex(a => sameAuthor(a, candidate));
    if (idx >= 0) {
      const existing = merged[idx];
      const mergedTitles = Array.from(
        new Set([...(existing.linked_manga_titles || []), ...(candidate.linked_manga_titles || [])])
      ).slice(0, 20);
      merged[idx] = {
        ...existing,
        name_jp: existing.name_jp || candidate.name_jp || null,
        anilist_staff_id: existing.anilist_staff_id ?? candidate.anilist_staff_id ?? null,
        linked_manga_titles: mergedTitles.length > 0 ? mergedTitles : undefined,
      };
    } else {
      merged.push(candidate);
    }
  }
  const persisted = await writeFollowedAuthors(merged, userId, options.updatedAt);
  await invalidateUserNewsCache(userId);
  return { authors: persisted.authors, authorsUpdatedAt: persisted.updatedAt };
}

export async function removeFollowedAuthorWithMeta(
  id: string,
  userId?: string | null
): Promise<{ authors: FollowedAuthor[]; authorsUpdatedAt: string }> {
  const cleanId = id.trim();
  const current = await readFollowedAuthors(userId);
  const next = current.filter(a => a.id !== cleanId);
  const persisted = await writeFollowedAuthors(next, userId);
  await invalidateUserNewsCache(userId);
  return { authors: persisted.authors, authorsUpdatedAt: persisted.updatedAt };
}

export async function removeFollowedAuthor(
  id: string,
  userId?: string | null
): Promise<FollowedAuthor[]> {
  const { authors } = await removeFollowedAuthorWithMeta(id, userId);
  return authors;
}

export function buildAuthorsSignature(authors: FollowedAuthor[]): string {
  return authors
    .map(a => `${a.name_en.trim().toLowerCase()}|${(a.name_jp || '').trim().replace(/\s+/g, '')}`)
    .sort()
    .join(';;');
}

function cacheScopeKey(userId?: string | null): string {
  return userId && userId.trim() ? `u_${hashUserId(userId.trim())}` : 'anon';
}

async function readDiskNewsCache(): Promise<Record<string, CacheEntry>> {
  try {
    const raw = await fs.readFile(getNewsCacheFilePath(), 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeDiskNewsCache(cache: Record<string, CacheEntry>): Promise<void> {
  try {
    const filePath = getNewsCacheFilePath();
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    await fs.writeFile(tempPath, JSON.stringify(cache), 'utf-8');
    await fs.rename(tempPath, filePath);
  } catch {
    // Non-fatal cache write failure
  }
}

async function invalidateUserNewsCache(userId?: string | null): Promise<void> {
  const scope = cacheScopeKey(userId);
  memoryNewsCache.delete(scope);
  const disk = await readDiskNewsCache();
  if (scope in disk) {
    delete disk[scope];
    await writeDiskNewsCache(disk);
  }
}

export function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTagsAndCollapse(raw: string): string {
  return decodeXmlEntities(decodeXmlEntities(raw))
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m?.[1] ? m[1].trim() : '';
}

function extractAtomLink(block: string): string {
  const linkHref = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i);
  if (linkHref?.[1]) return decodeXmlEntities(linkHref[1].trim());
  const rawLink = extractTag(block, 'link');
  return rawLink ? decodeXmlEntities(rawLink).trim() : '';
}

export function parseRssXml(xml: string, source: AuthorNewsItem['source']): RawRssItem[] {
  if (!xml || typeof xml !== 'string') return [];
  const items: RawRssItem[] = [];

  const rssItemRegex = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = rssItemRegex.exec(xml)) !== null) {
    const block = match[1];
    const title = stripTagsAndCollapse(extractTag(block, 'title'));
    const url = decodeXmlEntities(extractTag(block, 'link') || extractTag(block, 'guid')).trim();
    const snippetRaw =
      extractTag(block, 'description') || extractTag(block, 'content:encoded') || extractTag(block, 'summary');
    const snippet = stripTagsAndCollapse(snippetRaw).slice(0, 320);
    const pubRaw = extractTag(block, 'pubDate') || extractTag(block, 'dc:date') || extractTag(block, 'published');
    const parsedTime = Date.parse(decodeXmlEntities(pubRaw));
    const publishedAt = Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : '';

    if (title && /^https?:\/\//i.test(url)) {
      items.push({ title, url, source, publishedAt, snippet });
    }
  }

  if (items.length > 0) return items;

  const atomEntryRegex = /<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi;
  while ((match = atomEntryRegex.exec(xml)) !== null) {
    const block = match[1];
    const title = stripTagsAndCollapse(extractTag(block, 'title'));
    const url = extractAtomLink(block);
    const snippetRaw = extractTag(block, 'summary') || extractTag(block, 'content');
    const snippet = stripTagsAndCollapse(snippetRaw).slice(0, 320);
    const pubRaw = extractTag(block, 'published') || extractTag(block, 'updated');
    const parsedTime = Date.parse(decodeXmlEntities(pubRaw));
    const publishedAt = Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : '';

    if (title && /^https?:\/\//i.test(url)) {
      items.push({ title, url, source, publishedAt, snippet });
    }
  }

  return items;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * فلترة صارمة: لا يُقبل الخبر إلا إذا ظهر الاسم الكامل الدقيق للكاتب (بالإنجليزي أو الياباني)
 * داخل العنوان (title) أو المقتطف (snippet).
 */
export function matchesAuthorStrict(
  author: Pick<FollowedAuthor, 'name_en' | 'name_jp'>,
  title: string,
  snippet: string
): boolean {
  const haystack = `${title || ''} ${snippet || ''}`.replace(/\s+/g, ' ').trim();
  if (!haystack) return false;

  const en = (author.name_en || '').trim().replace(/\s+/g, ' ');
  if (en.length >= 2) {
    const hasLatinOrNum = /[a-zA-Z0-9]/.test(en);
    if (hasLatinOrNum) {
      const pattern = en
        .split(' ')
        .map(escapeRegExp)
        .join('\\s+');
      const regex = new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, 'iu');
      if (regex.test(haystack)) return true;
    } else {
      const collapsedHaystack = haystack.replace(/\s+/g, '');
      const collapsedEn = en.replace(/\s+/g, '');
      if (collapsedEn.length >= 2 && (haystack.includes(en) || collapsedHaystack.includes(collapsedEn))) {
        return true;
      }
    }
  }

  const jp = (author.name_jp || '').trim();
  if (jp.length >= 2) {
    const collapsedJp = jp.replace(/\s+/g, '');
    const collapsedHaystack = haystack.replace(/\s+/g, '');
    if (haystack.includes(jp) || collapsedHaystack.includes(collapsedJp)) {
      return true;
    }
  }

  return false;
}

const TRACKING_PARAMS = new Set(['fbclid', 'gclid', 'oc', 'ved', 'usg', 'ref', 'source']);

export function canonicalizeNewsUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    u.hash = '';
    for (const key of Array.from(u.searchParams.keys())) {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) {
        u.searchParams.delete(key);
      }
    }
    u.searchParams.sort();
    const cleaned = u.toString();
    return cleaned.endsWith('/') && u.pathname !== '/' ? cleaned.slice(0, -1) : cleaned;
  } catch {
    return rawUrl.trim().replace(/#.*$/, '').replace(/\/+$/, '');
  }
}

export function filterAndDeduplicateNews(
  rawItems: RawRssItem[],
  authors: FollowedAuthor[]
): AuthorNewsItem[] {
  if (!authors.length || !rawItems.length) return [];

  const byCanonicalUrl = new Map<string, AuthorNewsItem>();

  for (const raw of rawItems) {
    const matched = authors.filter(a => matchesAuthorStrict(a, raw.title, raw.snippet));
    if (matched.length === 0) continue;

    const canonical = canonicalizeNewsUrl(raw.url);
    const existing = byCanonicalUrl.get(canonical);
    if (existing) {
      for (const a of matched) {
        if (!existing.matchedAuthors.some(m => m.id === a.id)) {
          existing.matchedAuthors.push({ id: a.id, name_en: a.name_en, name_jp: a.name_jp });
        }
      }
      if (!existing.snippet && raw.snippet) existing.snippet = raw.snippet;
      if (!existing.publishedAt && raw.publishedAt) existing.publishedAt = raw.publishedAt;
      continue;
    }

    byCanonicalUrl.set(canonical, {
      id: `news_${crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 12)}`,
      title: raw.title,
      url: canonical,
      source: raw.source,
      publishedAt: raw.publishedAt,
      snippet: raw.snippet,
      matchedAuthors: matched.map(a => ({ id: a.id, name_en: a.name_en, name_jp: a.name_jp })),
    });
  }

  return Array.from(byCanonicalUrl.values()).sort((a, b) => {
    const ta = a.publishedAt ? Date.parse(a.publishedAt) || 0 : 0;
    const tb = b.publishedAt ? Date.parse(b.publishedAt) || 0 : 0;
    return tb - ta;
  });
}

export function buildGoogleNewsRssUrl(author: Pick<FollowedAuthor, 'name_en' | 'name_jp'>): string {
  const en = (author.name_en || '').trim().replace(/"/g, '');
  const jp = (author.name_jp || '').trim().replace(/"/g, '');
  const nameClause =
    en && jp && en.toLowerCase() !== jp.toLowerCase()
      ? `("${en}" OR "${jp}")`
      : `("${en || jp}")`;
  const q = `${nameClause} (manga OR anime OR fanbook OR new OR announces) when:30d`;
  return `https://news.google.com/rss/search?q=${encodeURIComponent(q)}`;
}

async function fetchRssText(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
        'User-Agent': 'AnimeDashboardAuthorNews/1.0',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFirstAvailableFeed(urls: string[], source: AuthorNewsItem['source']): Promise<RawRssItem[]> {
  for (const url of urls) {
    const xml = await fetchRssText(url);
    if (!xml) continue;
    const parsed = parseRssXml(xml, source);
    if (parsed.length > 0) return parsed;
  }
  return [];
}

async function fetchGoogleNewsForAuthors(authors: FollowedAuthor[]): Promise<RawRssItem[]> {
  const results: RawRssItem[] = [];
  for (let i = 0; i < authors.length; i += 4) {
    const batch = authors.slice(i, i + 4);
    const batchItems = await Promise.all(
      batch.map(async author => {
        const xml = await fetchRssText(buildGoogleNewsRssUrl(author));
        if (!xml) return [];
        return parseRssXml(xml, 'Google News');
      })
    );
    for (const list of batchItems) results.push(...list);
  }
  return results;
}

export async function fetchAuthorNewsForUser(
  userId?: string | null,
  options: { forceRefresh?: boolean } = {}
): Promise<{
  authors: FollowedAuthor[];
  authorsUpdatedAt: string | null;
  hasAuthorsRecord: boolean;
  items: AuthorNewsItem[];
  cachedAt: string | null;
  expiresAt: string | null;
  fromCache: boolean;
}> {
  const { authors, updatedAt: authorsUpdatedAt, hasRecord: hasAuthorsRecord } =
    await readFollowedAuthorsWithMeta(userId);
  if (authors.length === 0) {
    return {
      authors: [],
      authorsUpdatedAt,
      hasAuthorsRecord,
      items: [],
      cachedAt: null,
      expiresAt: null,
      fromCache: false,
    };
  }

  const scope = cacheScopeKey(userId);
  const signature = buildAuthorsSignature(authors);
  const now = Date.now();

  if (!options.forceRefresh) {
    const mem = memoryNewsCache.get(scope);
    if (mem && mem.signature === signature && Date.parse(mem.expiresAt) > now) {
      return {
        authors,
        authorsUpdatedAt,
        hasAuthorsRecord,
        items: mem.items,
        cachedAt: mem.cachedAt,
        expiresAt: mem.expiresAt,
        fromCache: true,
      };
    }

    const disk = await readDiskNewsCache();
    const diskEntry = disk[scope];
    if (diskEntry && diskEntry.signature === signature && Date.parse(diskEntry.expiresAt) > now) {
      memoryNewsCache.set(scope, diskEntry);
      return {
        authors,
        authorsUpdatedAt,
        hasAuthorsRecord,
        items: diskEntry.items,
        cachedAt: diskEntry.cachedAt,
        expiresAt: diskEntry.expiresAt,
        fromCache: true,
      };
    }
  }

  const [annItems, crItems, gnItems] = await Promise.all([
    fetchFirstAvailableFeed(ANN_RSS_URLS, 'Anime News Network'),
    fetchFirstAvailableFeed(CRUNCHYROLL_RSS_URLS, 'Crunchyroll News'),
    fetchGoogleNewsForAuthors(authors),
  ]);

  const filtered = filterAndDeduplicateNews([...annItems, ...crItems, ...gnItems], authors);
  const cachedAt = new Date(now).toISOString();
  const expiresAt = new Date(now + AUTHOR_NEWS_TTL_MS).toISOString();
  const entry: CacheEntry = { signature, items: filtered, cachedAt, expiresAt };

  memoryNewsCache.set(scope, entry);
  const disk = await readDiskNewsCache();
  disk[scope] = entry;
  await writeDiskNewsCache(disk);

  return {
    authors,
    authorsUpdatedAt,
    hasAuthorsRecord,
    items: filtered,
    cachedAt,
    expiresAt,
    fromCache: false,
  };
}

export async function searchAniListStaff(query: string): Promise<StaffSearchResult[]> {
  const q = query.trim();
  if (!q || q.length < 2) return [];

  const gql = `query ($search: String) {
    Page(perPage: 6) {
      staff(search: $search) {
        id
        name { full native }
        image { medium }
        staffMedia(perPage: 3, type: MANGA, sort: POPULARITY_DESC) {
          nodes {
            title { english romaji }
          }
        }
      }
    }
  }`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: gql, variables: { search: q } }),
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const json = await res.json();
    const list: any[] = Array.isArray(json?.data?.Page?.staff) ? json.data.Page.staff : [];
    return list
      .filter(s => s?.id && s?.name?.full)
      .map(s => ({
        anilistStaffId: Number(s.id),
        nameEn: String(s.name.full).trim(),
        nameJp: typeof s.name.native === 'string' && s.name.native.trim() ? s.name.native.trim() : null,
        imageUrl: typeof s.image?.medium === 'string' ? s.image.medium : null,
        notableWorks: Array.isArray(s.staffMedia?.nodes)
          ? s.staffMedia.nodes
              .map((n: any) => n?.title?.english || n?.title?.romaji)
              .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
              .slice(0, 3)
          : [],
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
