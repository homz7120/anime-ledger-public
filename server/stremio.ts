/**
 * عميل Stremio الخادمي: تسجيل الدخول وجلب المكتبة وفك تشفير bitfield الحلقات المعلم عليها بـ صح ✓ فقط.
 * لا يُخزّن البريد أو كلمة المرور أو authKey على الخادم أبداً.
 */
import zlib from 'zlib';

const STREMIO_API_BASE = 'https://api.strem.io/api';
const REQUEST_TIMEOUT_MS = 10_000;

export interface StremioWatchedItem {
  id: string;
  name: string;
  type: string;
  poster: string | null;
  /** عدد الحلقات التي عليها علامة صح ✓ فعلياً (أو 1 للفيلم المشاهد). */
  watchedCount: number;
  lastWatched: string | null;
  lastVideoId: string | null;
}

/** حساب عدد البتات المفعّلة (1) في بافر ثنائي — يطابق عدد الحلقات المعلم عليها بـ صح في Stremio */
export function countSetBits(buf: Buffer): number {
  let count = 0;
  for (let i = 0; i < buf.length; i++) {
    let b = buf[i];
    while (b > 0) {
      b &= b - 1;
      count++;
    }
  }
  return count;
}

/**
 * فك حقل state.watched الخاص بـ Stremio.
 * الصيغة الرسمية: `<lastVideoId>:<anchorIndex>:<base64(zlib(bitset))>`
 * نعيد عدد الحلقات المعلم عليها بـ صح فقط (وليس التشغيل الجزئي).
 */
export function parseStremioWatchedBitfield(watched: unknown): {
  watchedCount: number;
  lastVideoId: string | null;
} {
  if (typeof watched !== 'string' || !watched.trim()) {
    return { watchedCount: 0, lastVideoId: null };
  }
  const trimmed = watched.trim();
  const parts = trimmed.split(':');
  if (parts.length < 3) {
    return { watchedCount: 0, lastVideoId: null };
  }

  const b64 = parts[parts.length - 1];
  const lastVideoId = parts.slice(0, -2).join(':') || null;
  if (!b64) {
    return { watchedCount: 0, lastVideoId };
  }

  try {
    const raw = Buffer.from(b64, 'base64');
    if (raw.length === 0) return { watchedCount: 0, lastVideoId };
    let inflated: Buffer;
    try {
      inflated = zlib.inflateSync(raw);
    } catch {
      inflated = zlib.inflateRawSync(raw);
    }
    return {
      watchedCount: countSetBits(inflated),
      lastVideoId,
    };
  } catch {
    return { watchedCount: 0, lastVideoId };
  }
}

function parseEpisodeFromVideoId(videoId: string | null): number {
  if (!videoId || !videoId.trim()) return 0;
  const parts = videoId.trim().split(':');
  if (parts.length >= 3) {
    const ep = Number(parts[parts.length - 1]);
    if (Number.isFinite(ep) && ep > 0 && ep < 5000) return Math.floor(ep);
  }
  return 0;
}

/** استخراج كل الأعمال التي فتحها أو شاهدها المستخدم (حتى بدون إضافتها للمكتبة أو بدون علامة صح) */
export function extractStremioWatchedItems(rawLibrary: unknown): StremioWatchedItem[] {
  if (!Array.isArray(rawLibrary)) return [];

  const results: StremioWatchedItem[] = [];
  for (const entry of rawLibrary) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, any>;

    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const id = typeof item._id === 'string' ? item._id.trim() : '';
    if (!name || !id) continue;

    const type = typeof item.type === 'string' ? item.type.toLowerCase() : 'series';
    const state = item.state && typeof item.state === 'object' ? item.state : {};

    const stateVideoId =
      typeof state.video_id === 'string' && state.video_id.trim() ? state.video_id.trim() : null;
    let watchedVideoId: string | null = null;
    let watchedCount = 0;

    if (typeof state.watched === 'string' && state.watched.trim()) {
      const parsed = parseStremioWatchedBitfield(state.watched);
      watchedCount = parsed.watchedCount;
      if (parsed.lastVideoId) watchedVideoId = parsed.lastVideoId;
    }

    const lastVideoId = stateVideoId || watchedVideoId;

    const flagged = Number(state.flaggedWatched) > 0 || state.flaggedWatched === true;
    const times = Number(state.timesWatched) > 0;
    const timeOffset = Number(state.timeOffset) > 0;
    const overallTimeWatched = Number(state.overallTimeWatched) > 0;
    const hasVideoOpened = Boolean(stateVideoId || watchedVideoId);
    const hasLastWatched = typeof state.lastWatched === 'string' && Boolean(state.lastWatched.trim());
    const stateEp = Number(state.episode) > 0 ? Math.floor(Number(state.episode)) : 0;
    const stateVideoEp = parseEpisodeFromVideoId(stateVideoId);
    const watchedVideoEp = parseEpisodeFromVideoId(watchedVideoId);

    const anyWatchActivity =
      watchedCount > 0 ||
      flagged ||
      times ||
      timeOffset ||
      overallTimeWatched ||
      hasVideoOpened ||
      hasLastWatched ||
      stateEp > 0;

    if (!anyWatchActivity) continue;

    if (type === 'movie') {
      watchedCount = Math.max(watchedCount, 1);
    } else {
      watchedCount = Math.max(watchedCount, stateVideoEp, watchedVideoEp, stateEp, 1);
    }

    results.push({
      id,
      name,
      type,
      poster: typeof item.poster === 'string' && item.poster.trim() ? item.poster.trim() : null,
      watchedCount,
      lastWatched: hasLastWatched ? state.lastWatched : null,
      lastVideoId,
    });
  }

  // ترتيب الأحدث مشاهدة أولاً لضمان التقاط آخر التحديثات دائماً
  results.sort((a, b) => {
    const ta = a.lastWatched ? Date.parse(a.lastWatched) || 0 : 0;
    const tb = b.lastWatched ? Date.parse(b.lastWatched) || 0 : 0;
    return tb - ta;
  });

  return results;
}

async function postStremio(endpoint: string, payload: Record<string, unknown>): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${STREMIO_API_BASE}/${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error?.message || `Stremio HTTP ${res.status}`;
      throw new Error(msg);
    }
    if (data?.error) {
      const msg = data.error.message || 'خطأ في مصادقة Stremio';
      const err: any = new Error(msg);
      err.stremioCode = data.error.code;
      throw err;
    }
    return data?.result;
  } finally {
    clearTimeout(timer);
  }
}

export async function loginStremio(email: string, password: string): Promise<{
  authKey: string;
  email: string;
}> {
  const result = await postStremio('login', {
    type: 'Auth',
    email: email.trim(),
    password,
    facebook: false,
  });
  const authKey = typeof result?.authKey === 'string' ? result.authKey.trim() : '';
  if (!authKey) {
    throw new Error('لم يُرجع Stremio مفتاح جلسة صالح. تحقق من البريد وكلمة المرور.');
  }
  return {
    authKey,
    email: result?.user?.email || email.trim(),
  };
}

export async function fetchStremioWatchedLibrary(authKey: string): Promise<StremioWatchedItem[]> {
  const result = await postStremio('datastoreGet', {
    type: 'DatastoreGet',
    authKey: authKey.trim(),
    collection: 'libraryItem',
    ids: [],
    all: true,
  });
  return extractStremioWatchedItems(result);
}

export interface ResolvedStremioNewAnime {
  stremioId: string;
  stremioName: string;
  watchedCount: number;
  lastWatched: string | null;
  anilistId: number;
  malId: number | null;
  nameEn: string;
  nameRomaji: string;
  episodes: number;
  episodeMinutes: number | null;
  format: string | null;
  rating: number | null;
  genres: string[];
  synopsis: string;
  imageUrl: string | null;
}

export function normalizeTitleForAnimeCheck(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/\(\d{4}\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[^a-z0-9\u0600-\u06ff\u3040-\u30ff\u4e00-\u9fff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * تحقق صارم بأن نتيجة AniList تطابق عنوان Stremio فعلاً حتى لا تُضاف مسلسلات أو أفلام غير أنمي بالخطأ.
 */
export function isStrictAniListTitleMatch(stremioTitle: string, candidateTitles: string[]): boolean {
  const target = normalizeTitleForAnimeCheck(stremioTitle);
  if (!target || target.length < 2) return false;

  for (const raw of candidateTitles) {
    const cand = normalizeTitleForAnimeCheck(raw);
    if (!cand) continue;
    if (cand === target) return true;
    const minLen = Math.min(cand.length, target.length);
    const maxLen = Math.max(cand.length, target.length);
    if (minLen >= 5 && (cand.includes(target) || target.includes(cand)) && minLen / maxLen >= 0.72) {
      return true;
    }
  }
  return false;
}

const animeResolveCache = new Map<string, { value: Omit<ResolvedStremioNewAnime, 'stremioId' | 'stremioName' | 'watchedCount' | 'lastWatched'> | null; expiresAt: number }>();
const ANIME_RESOLVE_TTL_MS = 10 * 60 * 1000;

const BLOCKED_STREMIO_ADULT_RE =
  /\b(hentai|porno?|pornography|xxx|erotica|eroge|r-?18|rx\s*-\s*hentai|nsfw|jav|hanime|nhentai|pornhub|xvideos|doujinshi)\b|إباحي|هينتاي|هنتاي|بورن/i;
const BLOCKED_STREMIO_ID_PREFIXES = ['hanime:', 'hentai:', 'porn:', 'xxx:', 'adult:', 'jav:', 'nsfw:', 'nhentai:'];

async function isBlockedOnKuroiru(title: string): Promise<boolean> {
  const target = normalizeTitleForAnimeCheck(title);
  if (!target) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`https://kuroiru.co/backend/api?type=search&q=${encodeURIComponent(title)}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; AnimeLedger/15; +https://kuroiru.co/app)',
        Referer: 'https://kuroiru.co/app',
      },
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    const rows = Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : [];
    for (const row of rows.slice(0, 5)) {
      const rowTitle = normalizeTitleForAnimeCheck(String(row?.title || row?.name || ''));
      if (!rowTitle) continue;
      if (rowTitle === target || (target.length >= 5 && (rowTitle.includes(target) || target.includes(rowTitle)))) {
        const blob = JSON.stringify(row).toLowerCase();
        if (row?.isAdult === true || row?.hentai === true || row?.nsfw === true || /\b(hentai|erotica|rx|r-?18|adult)\b/i.test(blob)) {
          return true;
        }
      }
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function lookupAniListSingleAnime(item: StremioWatchedItem) {
  const cleanName = item.name.replace(/\(\d{4}\)/g, '').trim();
  const idLower = item.id.toLowerCase();
  if (BLOCKED_STREMIO_ID_PREFIXES.some((p) => idLower.startsWith(p)) || BLOCKED_STREMIO_ADULT_RE.test(cleanName)) {
    return null;
  }

  const cacheKey = `${idLower}|${cleanName.toLowerCase()}`;
  const cached = animeResolveCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const anilistIdMatch = idLower.match(/^anilist:(\d+)$/);
  const malIdMatch = idLower.match(/^mal:(\d+)$/);

  let gql: string;
  let variables: Record<string, unknown>;
  if (anilistIdMatch) {
    gql = `query ($id: Int) {
      Media(id: $id, type: ANIME) {
        id idMal isAdult format episodes duration averageScore genres synonyms
        tags { name isAdult }
        title { romaji english native }
        description(asHtml: false)
        coverImage { large medium }
      }
    }`;
    variables = { id: Number(anilistIdMatch[1]) };
  } else if (malIdMatch) {
    gql = `query ($idMal: Int) {
      Media(idMal: $idMal, type: ANIME) {
        id idMal isAdult format episodes duration averageScore genres synonyms
        tags { name isAdult }
        title { romaji english native }
        description(asHtml: false)
        coverImage { large medium }
      }
    }`;
    variables = { idMal: Number(malIdMatch[1]) };
  } else {
    gql = `query ($search: String) {
      Media(search: $search, type: ANIME) {
        id idMal isAdult format episodes duration averageScore genres synonyms
        tags { name isAdult }
        title { romaji english native }
        description(asHtml: false)
        coverImage { large medium }
      }
    }`;
    variables = { search: cleanName };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const [res, kuroiruAdult] = await Promise.all([
      fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: gql, variables }),
        signal: controller.signal,
      }),
      isBlockedOnKuroiru(cleanName),
    ]);
    if (kuroiruAdult) {
      animeResolveCache.set(cacheKey, { value: null, expiresAt: Date.now() + ANIME_RESOLVE_TTL_MS });
      return null;
    }
    if (!res.ok) {
      return null;
    }
    const json = await res.json();
    const media = json?.data?.Media;
    if (!media || !media.id) {
      animeResolveCache.set(cacheKey, { value: null, expiresAt: Date.now() + ANIME_RESOLVE_TTL_MS });
      return null;
    }

    const genresLower = Array.isArray(media.genres) ? media.genres.map((g: string) => String(g).toLowerCase()) : [];
    const tags = Array.isArray(media.tags) ? media.tags : [];
    const isAdultMedia =
      media.isAdult === true ||
      genresLower.includes('hentai') ||
      genresLower.includes('erotica') ||
      tags.some((t: any) => t?.isAdult === true || String(t?.name || '').toLowerCase() === 'hentai') ||
      BLOCKED_STREMIO_ADULT_RE.test(`${media.title?.english || ''} ${media.title?.romaji || ''} ${media.description || ''}`);

    if (isAdultMedia) {
      animeResolveCache.set(cacheKey, { value: null, expiresAt: Date.now() + ANIME_RESOLVE_TTL_MS });
      return null;
    }

    const titles: string[] = [
      media.title?.english,
      media.title?.romaji,
      media.title?.native,
      ...(Array.isArray(media.synonyms) ? media.synonyms : []),
    ].filter((t): t is string => typeof t === 'string' && t.trim().length > 0);

    // إذا كان البحث بالاسم (وليس معرّف أنمي مباشر)، اشترط تطابقاً صارماً لاستبعاد غير الأنمي
    if (!anilistIdMatch && !malIdMatch && !isStrictAniListTitleMatch(cleanName, titles)) {
      animeResolveCache.set(cacheKey, { value: null, expiresAt: Date.now() + ANIME_RESOLVE_TTL_MS });
      return null;
    }

    const rawDesc = String(media.description || '').replace(/<[^>]*>/g, '').trim();
    const resolved = {
      anilistId: Number(media.id),
      malId: media.idMal ? Number(media.idMal) : null,
      nameEn: media.title?.english || media.title?.romaji || cleanName,
      nameRomaji: media.title?.romaji || media.title?.english || cleanName,
      episodes: Number(media.episodes) > 0 ? Number(media.episodes) : 0,
      episodeMinutes: Number(media.duration) > 0 ? Number(media.duration) : null,
      format: media.format || null,
      rating: media.averageScore ? Math.round((media.averageScore / 10) * 10) / 10 : null,
      genres: Array.isArray(media.genres) ? media.genres.slice(0, 5) : [],
      synopsis: rawDesc ? (rawDesc.length > 220 ? rawDesc.slice(0, 220) + '...' : rawDesc) : '',
      imageUrl: media.coverImage?.large || media.coverImage?.medium || null,
    };
    animeResolveCache.set(cacheKey, { value: resolved, expiresAt: Date.now() + ANIME_RESOLVE_TTL_MS });
    return resolved;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * يتحقق من قائمة عناصر Stremio المعلّمة بصح وغير الموجودة في السجل، ويعيد الأنميات الحقيقية فقط عبر AniList.
 */
export async function resolveStremioNewAnime(items: StremioWatchedItem[]): Promise<ResolvedStremioNewAnime[]> {
  const candidates = items
    .filter(it => it && it.watchedCount > 0 && typeof it.name === 'string' && it.name.trim().length >= 2)
    .slice(0, 80);

  const resolved: ResolvedStremioNewAnime[] = [];
  const seenAnilistIds = new Set<number>();

  // تشغيل على دفعات (5 بالتوازي) لتغطية كل المكتبة بسرعة دون تجاوز حد الطلبات
  for (let i = 0; i < candidates.length; i += 5) {
    const batch = candidates.slice(i, i + 5);
    const batchResults = await Promise.all(
      batch.map(async item => {
        const match = await lookupAniListSingleAnime(item);
        return { item, match };
      })
    );
    for (const { item, match } of batchResults) {
      if (!match || seenAnilistIds.has(match.anilistId)) continue;
      seenAnilistIds.add(match.anilistId);
      resolved.push({
        stremioId: item.id,
        stremioName: item.name,
        watchedCount: item.watchedCount,
        lastWatched: item.lastWatched,
        ...match,
      });
    }
    if (i + 5 < candidates.length) {
      await new Promise(r => setTimeout(r, 250));
    }
  }

  return resolved;
}
