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

/** استخراج ملخص العناصر التي عليها علامة صح ✓ فقط من مكتبة Stremio الخام */
export function extractStremioWatchedItems(rawLibrary: unknown): StremioWatchedItem[] {
  if (!Array.isArray(rawLibrary)) return [];

  const results: StremioWatchedItem[] = [];
  for (const entry of rawLibrary) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, any>;
    if (item.removed === true) continue;

    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const id = typeof item._id === 'string' ? item._id.trim() : '';
    if (!name || !id) continue;

    const type = typeof item.type === 'string' ? item.type.toLowerCase() : 'series';
    const state = item.state && typeof item.state === 'object' ? item.state : {};

    let watchedCount = 0;
    let lastVideoId: string | null = typeof state.video_id === 'string' ? state.video_id : null;

    if (typeof state.watched === 'string' && state.watched.trim()) {
      const parsed = parseStremioWatchedBitfield(state.watched);
      watchedCount = parsed.watchedCount;
      if (parsed.lastVideoId) lastVideoId = parsed.lastVideoId;
    }

    // للأفلام: Stremio يسجّل علامة الصح عبر flaggedWatched أو timesWatched
    if (watchedCount === 0 && type === 'movie') {
      const flagged = Number(state.flaggedWatched) > 0;
      const times = Number(state.timesWatched) > 0;
      if (flagged || times) {
        watchedCount = 1;
      }
    }

    // نهتم فقط بالعناصر التي عليها علامة صح واحدة على الأقل
    if (watchedCount <= 0) continue;

    results.push({
      id,
      name,
      type,
      poster: typeof item.poster === 'string' && item.poster.trim() ? item.poster.trim() : null,
      watchedCount,
      lastWatched: typeof state.lastWatched === 'string' ? state.lastWatched : null,
      lastVideoId,
    });
  }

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

async function lookupAniListSingleAnime(item: StremioWatchedItem) {
  const cleanName = item.name.replace(/\(\d{4}\)/g, '').trim();
  const cacheKey = `${item.id.toLowerCase()}|${cleanName.toLowerCase()}`;
  const cached = animeResolveCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const anilistIdMatch = item.id.toLowerCase().match(/^anilist:(\d+)$/);
  const malIdMatch = item.id.toLowerCase().match(/^mal:(\d+)$/);

  let gql: string;
  let variables: Record<string, unknown>;
  if (anilistIdMatch) {
    gql = `query ($id: Int) {
      Media(id: $id, type: ANIME) {
        id idMal format episodes duration averageScore genres synonyms
        title { romaji english native }
        description(asHtml: false)
        coverImage { large medium }
      }
    }`;
    variables = { id: Number(anilistIdMatch[1]) };
  } else if (malIdMatch) {
    gql = `query ($idMal: Int) {
      Media(idMal: $idMal, type: ANIME) {
        id idMal format episodes duration averageScore genres synonyms
        title { romaji english native }
        description(asHtml: false)
        coverImage { large medium }
      }
    }`;
    variables = { idMal: Number(malIdMatch[1]) };
  } else {
    gql = `query ($search: String) {
      Media(search: $search, type: ANIME) {
        id idMal format episodes duration averageScore genres synonyms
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
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: gql, variables }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return null;
    }
    const json = await res.json();
    const media = json?.data?.Media;
    if (!media || !media.id) {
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
    .slice(0, 20);

  const resolved: ResolvedStremioNewAnime[] = [];
  const seenAnilistIds = new Set<number>();

  // تشغيل على دفعات صغيرة (3 بالتوازي) لتفادي حد الطلبات 429
  for (let i = 0; i < candidates.length; i += 3) {
    const batch = candidates.slice(i, i + 3);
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
    if (i + 3 < candidates.length) {
      await new Promise(r => setTimeout(r, 350));
    }
  }

  return resolved;
}
