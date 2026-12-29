import { JikanAnimeResult } from '../types';

/** Convert common Jikan duration strings or numeric provider values to minutes. */
export function normalizeEpisodeMinutes(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.min(300, Math.max(1, Math.round(value)));
  }
  if (typeof value !== 'string' || !value.trim()) return null;
  const text = value.toLowerCase();
  const hours = text.match(/(\d+)\s*(?:hours?|hrs?|h)\b/);
  const minutes = text.match(/(\d+)\s*(?:minutes?|mins?|m)\b/);
  if (hours || minutes) {
    const total = (hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0);
    return total > 0 ? Math.min(300, total) : null;
  }
  const match = text.match(/^\s*(\d{1,3})\s*$/);
  return match ? Math.min(300, Math.max(1, Number(match[1]))) : null;
}

function cleanSearchQuery(q: string): string {
  const withoutTags = q.replace(/\b(Sub|Dub|Subtitled|Dubbed)\b/gi, '');
  const stripped = withoutTags.replace(/\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, '').trim();
  return stripped || withoutTags.trim() || q;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const detailsCache = new Map<string, { value: JikanAnimeResult; expiresAt: number }>();
const searchCache = new Map<string, { value: JikanAnimeResult[]; expiresAt: number }>();

function getCached<T>(cache: Map<string, { value: T; expiresAt: number }>, key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function setCached<T>(cache: Map<string, { value: T; expiresAt: number }>, key: string, value: T) {
  if (cache.size > 100) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

/** Ensure API timeout timers are cleared even when fetch rejects or returns an error. */
async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 4000,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * جلب بيانات احتياطية من AniList GraphQL في حال تعذر الاتصال بـ Jikan
 */
async function fetchAniListFallbackSingle(animeName: string): Promise<JikanAnimeResult | null> {
  const cleanQ = cleanSearchQuery(animeName);
  try {
    const gql = `query ($search: String) {
      Media(search: $search, type: ANIME) {
        id
        idMal
        title { romaji english native }
        format
        episodes
        duration
        genres
        averageScore
        description(asHtml: false)
        coverImage { large medium }
      }
    }`;
    const response = await fetchWithTimeout('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: gql, variables: { search: cleanQ } }),
    }, 4000);

    if (response.ok) {
      const result = await response.json();
      const media = result?.data?.Media;
      if (media) {
        const rawDesc = (media.description || '').replace(/<[^>]*>/g, '').trim();
        return {
          nameAr: media.title?.romaji || media.title?.english || animeName,
          source: 'AniList',
          format: media.format || null,
          nameEn: media.title?.english || media.title?.romaji || cleanQ,
          episodes: Number(media.episodes) > 0 ? Number(media.episodes) : 0,
          episodeMinutes: normalizeEpisodeMinutes(media.duration),
          genres: Array.isArray(media.genres) ? media.genres.slice(0, 4) : [],
          synopsis: rawDesc ? (rawDesc.length > 180 ? rawDesc.slice(0, 180) + '...' : rawDesc) : 'لا يوجد وصف متاح.',
          rating: media.averageScore ? Math.round((media.averageScore / 10) * 10) / 10 : null,
          imageUrl: media.coverImage?.large || media.coverImage?.medium || null,
          malId: media.idMal || null
        };
      }
    }
  } catch (err: any) {
    if (err?.name !== 'AbortError') {
      console.warn('AniList single fallback warning:', err?.message || err);
    }
  }
  return null;
}

/**
 * Fetch detail metadata in the same AniList, Jikan, Kitsu order as search.
 */
export async function fetchAnimeDetails(animeName: string): Promise<JikanAnimeResult | null> {
  const cleanQ = cleanSearchQuery(animeName);
  const cacheKey = cleanQ.toLowerCase();
  const cached = getCached(detailsCache, cacheKey);
  if (cached) return cached;

  const aniList = await fetchAniListFallbackSingle(cleanQ);
  if (aniList) {
    setCached(detailsCache, cacheKey, aniList);
    return aniList;
  }

  try {
    const response = await fetchWithTimeout(
      `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(cleanQ)}&limit=1`,
      {},
      2500,
    );

    if (response.ok) {
      const result = await response.json();
      if (result.data && result.data.length > 0) {
        const anime = result.data[0];
        const mapped: JikanAnimeResult = {
          nameAr: animeName,
          source: 'Jikan',
          format: anime.type || null,
          nameEn: anime.title_english || anime.title || cleanQ,
          episodes: Number(anime.episodes) > 0 ? Number(anime.episodes) : 0,
          episodeMinutes: normalizeEpisodeMinutes(anime.duration),
          genres: Array.isArray(anime.genres) ? anime.genres.map((genre: any) => genre.name).filter(Boolean).slice(0, 4) : [],
          synopsis: anime.synopsis ? (anime.synopsis.slice(0, 180) + '...') : 'لا يوجد وصف متاح.',
          rating: anime.score ? Math.round(anime.score * 10) / 10 : null,
          imageUrl: anime.images?.jpg?.large_image_url || anime.images?.jpg?.image_url || null,
          malId: anime.mal_id || null
        };
        setCached(detailsCache, cacheKey, mapped);
        return mapped;
      }
    }
  } catch (error: any) {
    if (error?.name !== 'AbortError') {
      console.warn('Jikan API detail fallback notice:', error?.message || error);
    }
  }

  // Kitsu is the final fallback after AniList and Jikan.
  const kitsu = await searchKitsuAnimeList(cleanQ, 1);
  if (kitsu[0]) {
    setCached(detailsCache, cacheKey, kitsu[0]);
    return kitsu[0];
  }
  return null;
}

/** مزود ثالث احتياطي: Kitsu عند تعذر Jikan وAniList. */
async function searchKitsuAnimeList(query: string, limit = 5): Promise<JikanAnimeResult[]> {
  const cleanQ = cleanSearchQuery(query);
  if (!cleanQ) return [];
  const url = new URL('https://kitsu.io/api/edge/anime');
  url.searchParams.set('filter[text]', cleanQ);
  url.searchParams.set('page[limit]', String(Math.min(20, Math.max(1, limit))));
  url.searchParams.set('sort', '-userCount');

  try {
    const response = await fetchWithTimeout(url.toString(), {
      headers: { Accept: 'application/vnd.api+json' },
    }, 3500);
    if (!response.ok) return [];
    const result = await response.json();
    const data = Array.isArray(result?.data) ? result.data : [];
    return data.map((entry: any): JikanAnimeResult => {
      const attrs = entry?.attributes || {};
      const titles = attrs.titles || {};
      const rating = Number(attrs.averageRating);
      const synopsis = String(attrs.synopsis || '').replace(/<[^>]*>/g, '').trim();
      return {
        nameAr: titles.en_jp || attrs.canonicalTitle || titles.en || cleanQ,
        source: 'Kitsu',
        format: attrs.subtype || null,
        nameEn: titles.en || titles.en_jp || attrs.canonicalTitle || cleanQ,
        episodes: Number(attrs.episodeCount) > 0 ? Number(attrs.episodeCount) : 0,
        episodeMinutes: normalizeEpisodeMinutes(attrs.episodeLength),
        synopsis: synopsis ? (synopsis.length > 180 ? synopsis.slice(0, 180) + '...' : synopsis) : 'لا يوجد وصف متاح.',
        rating: Number.isFinite(rating) && rating > 0 ? Math.round(rating) / 10 : null,
        imageUrl: attrs.posterImage?.large || attrs.posterImage?.medium || attrs.posterImage?.small || null,
        malId: null,
      };
    });
  } catch (error: any) {
    if (error?.name !== 'AbortError') console.warn('Kitsu fallback notice:', error?.message || error);
    return [];
  }
}

/**
 * دالة البحث الموحّد المعتمدة: AniList أولاً (مع المواسم والنوع والسنة والتصنيفات)، ثم Jikan (MAL)، ثم Kitsu.
 */
export async function searchJikanAnimeList(query: string): Promise<JikanAnimeResult[]> {
  const cleanQ = cleanSearchQuery(query);
  if (!cleanQ) return [];
  const cacheKey = cleanQ.toLowerCase();
  const cached = getCached(searchCache, cacheKey);
  if (cached) return cached;

  // 1. Primary: AniList GraphQL
  try {
    const gql = `query ($search: String) {
      Page(page: 1, perPage: 8) {
        media(search: $search, type: ANIME, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
          id
          idMal
          title { romaji english native }
          format
          status
          seasonYear
          genres
          episodes
          duration
          averageScore
          description(asHtml: false)
          coverImage { large medium }
        }
      }
    }`;
    const res = await fetchWithTimeout('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: gql, variables: { search: cleanQ } }),
    }, 4500);
    if (res.ok) {
      const data = await res.json();
      const list = data?.data?.Page?.media;
      if (Array.isArray(list) && list.length > 0) {
        const mapped: JikanAnimeResult[] = list.map((m: any): JikanAnimeResult => {
          const rawDesc = (m.description || '').replace(/<[^>]*>/g, '').trim();
          return {
            nameAr: m.title?.romaji || m.title?.english || query,
            source: 'AniList',
            format: m.format || null,
            status: m.status || null,
            year: Number(m.seasonYear) > 0 ? Number(m.seasonYear) : null,
            genres: Array.isArray(m.genres) ? m.genres.slice(0, 4) : [],
            nameEn: m.title?.english || m.title?.romaji || query,
            episodes: Number(m.episodes) > 0 ? Number(m.episodes) : 0,
            episodeMinutes: normalizeEpisodeMinutes(m.duration),
            synopsis: rawDesc ? (rawDesc.length > 180 ? rawDesc.slice(0, 180) + '...' : rawDesc) : 'لا يوجد وصف.',
            rating: m.averageScore ? Math.round((m.averageScore / 10) * 10) / 10 : null,
            imageUrl: m.coverImage?.large || m.coverImage?.medium || null,
            malId: m.idMal || null,
            anilistId: m.id || null,
          };
        });
        setCached(searchCache, cacheKey, mapped);
        return mapped;
      }
    }
  } catch (err: any) {
    if (err?.name !== 'AbortError') {
      console.warn('AniList search notice, switching to Jikan:', err?.message || err);
    }
  }

  // 2. Fallback: Jikan (MyAnimeList)
  try {
    const response = await fetchWithTimeout(
      `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(cleanQ)}&limit=8`,
      {},
      3000,
    );

    if (response.ok) {
      const result = await response.json();
      if (result.data && Array.isArray(result.data) && result.data.length > 0) {
        const mapped: JikanAnimeResult[] = result.data.map((anime: any): JikanAnimeResult => ({
          nameAr: anime.title,
          source: 'Jikan',
          format: anime.type || null,
          status: anime.status || null,
          year: Number(anime.year) > 0 ? Number(anime.year) : null,
          genres: Array.isArray(anime.genres) ? anime.genres.map((g: any) => g.name).filter(Boolean).slice(0, 4) : [],
          nameEn: anime.title_english || anime.title,
          episodes: Number(anime.episodes) > 0 ? Number(anime.episodes) : 0,
          episodeMinutes: normalizeEpisodeMinutes(anime.duration),
          synopsis: anime.synopsis ? (anime.synopsis.slice(0, 180) + '...') : 'لا يوجد وصف.',
          rating: anime.score ? Math.round(anime.score * 10) / 10 : null,
          imageUrl: anime.images?.jpg?.image_url || null,
          malId: anime.mal_id || null,
          anilistId: null,
        }));
        setCached(searchCache, cacheKey, mapped);
        return mapped;
      }
    }
  } catch (err: any) {
    if (err?.name !== 'AbortError') {
      console.warn('Jikan search fallback warning:', err?.message || err);
    }
  }

  // 3. Fallback: Kitsu
  const kitsuResults = await searchKitsuAnimeList(cleanQ, 6);
  if (kitsuResults.length > 0) setCached(searchCache, cacheKey, kitsuResults);
  return kitsuResults;
}

/** استخراج معرّف العمل من رابط AniList أو MyAnimeList */
export function parseAnimeUrl(input: string): { provider: 'anilist' | 'mal'; id: number } | null {
  const text = input.trim();
  const anilistMatch = text.match(/anilist\.co\/anime\/(\d+)/i);
  if (anilistMatch) {
    const id = Number(anilistMatch[1]);
    return Number.isFinite(id) && id > 0 ? { provider: 'anilist', id } : null;
  }
  const malMatch = text.match(/myanimelist\.net\/anime\/(\d+)/i);
  if (malMatch) {
    const id = Number(malMatch[1]);
    return Number.isFinite(id) && id > 0 ? { provider: 'mal', id } : null;
  }
  return null;
}

/** جلب بيانات أنمي مباشرة عبر رابط AniList أو MyAnimeList */
export async function fetchAnimeByUrl(url: string): Promise<JikanAnimeResult | null> {
  const parsed = parseAnimeUrl(url);
  if (!parsed) return null;

  const cacheKey = `url:${parsed.provider}:${parsed.id}`;
  const cached = getCached(detailsCache, cacheKey);
  if (cached) return cached;

  if (parsed.provider === 'mal') {
    try {
      const res = await fetchWithTimeout(`https://api.jikan.moe/v4/anime/${parsed.id}`, {}, 3000);
      if (res.ok) {
        const json = await res.json();
        const anime = json?.data;
        if (anime) {
          const mapped: JikanAnimeResult = {
            nameAr: anime.title_english || anime.title || `MAL #${parsed.id}`,
            source: 'Jikan',
            format: anime.type || null,
            nameEn: anime.title_english || anime.title || `MAL #${parsed.id}`,
            episodes: Number(anime.episodes) > 0 ? Number(anime.episodes) : 0,
            episodeMinutes: normalizeEpisodeMinutes(anime.duration),
            synopsis: anime.synopsis ? `${anime.synopsis.slice(0, 180)}...` : 'لا يوجد وصف متاح.',
            rating: anime.score ? Math.round(anime.score * 10) / 10 : null,
            imageUrl: anime.images?.jpg?.large_image_url || anime.images?.jpg?.image_url || null,
            malId: anime.mal_id || parsed.id,
          };
          setCached(detailsCache, cacheKey, mapped);
          return mapped;
        }
      }
    } catch {
      // Fallback to AniList idMal
    }
  }

  try {
    const gql = parsed.provider === 'anilist'
      ? `query ($id: Int) { Media(id: $id, type: ANIME) { id idMal title { romaji english } format episodes duration averageScore description(asHtml: false) coverImage { large medium } } }`
      : `query ($id: Int) { Media(idMal: $id, type: ANIME) { id idMal title { romaji english } format episodes duration averageScore description(asHtml: false) coverImage { large medium } } }`;
    const res = await fetchWithTimeout('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: gql, variables: { id: parsed.id } }),
    }, 4000);
    if (res.ok) {
      const json = await res.json();
      const media = json?.data?.Media;
      if (media) {
        const rawDesc = (media.description || '').replace(/<[^>]*>/g, '').trim();
        const mapped: JikanAnimeResult = {
          nameAr: media.title?.romaji || media.title?.english || `AniList #${media.id}`,
          source: 'AniList',
          format: media.format || null,
          nameEn: media.title?.english || media.title?.romaji || `AniList #${media.id}`,
          episodes: Number(media.episodes) > 0 ? Number(media.episodes) : 0,
          episodeMinutes: normalizeEpisodeMinutes(media.duration),
          synopsis: rawDesc ? (rawDesc.length > 180 ? `${rawDesc.slice(0, 180)}...` : rawDesc) : 'لا يوجد وصف متاح.',
          rating: media.averageScore ? Math.round((media.averageScore / 10) * 10) / 10 : null,
          imageUrl: media.coverImage?.large || media.coverImage?.medium || null,
          malId: media.idMal || (parsed.provider === 'mal' ? parsed.id : null),
        };
        setCached(detailsCache, cacheKey, mapped);
        return mapped;
      }
    }
  } catch {
    // ignore
  }
  return null;
}
