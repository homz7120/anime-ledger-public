interface AnimeFetchResult {
  nameEn: string;
  format: string | null;
  episodeMinutes: number | null;
  episodes: number;
  rating: number | null;
  synopsis: string;
  imageUrl: string | null;
  malId?: number | null;
  anilistId?: number | null;
  source?: 'AniList' | 'Jikan' | 'Kitsu';
  year?: number | null;
}

function parseRuntimeMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const text = value.toLowerCase();
  const hours = text.match(/(\d+)\s*(?:hours?|hrs?|h)\b/);
  const minutes = text.match(/(\d+)\s*(?:minutes?|mins?|m)\b/);
  const total = (hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0);
  return total > 0 && total <= 300 ? total : null;
}

function cleanSearchQuery(q: string): string {
  const withoutTags = q.replace(/\b(Sub|Dub|Subtitled|Dubbed)\b/gi, '');
  const stripped = withoutTags.replace(/\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, '').trim();
  return stripped || withoutTags.trim() || q;
}

/** Primary: AniList GraphQL lookup */
async function fetchAniList(query: string): Promise<AnimeFetchResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const cleanQ = cleanSearchQuery(query);
  try {
    const gql = `query ($search: String) {
      Media(search: $search, type: ANIME) {
        id
        idMal
        title { romaji english native }
        format
        episodes
        duration
        seasonYear
        averageScore
        description(asHtml: false)
        coverImage { large medium }
      }
    }`;
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: gql, variables: { search: cleanQ } }),
      signal: controller.signal,
    });
    if (res.ok) {
      const data = await res.json();
      const media = data?.data?.Media;
      if (media) {
        const rawDesc = (media.description || '').replace(/<[^>]*>/g, '').trim();
        return {
          nameEn: media.title?.english || media.title?.romaji || cleanQ,
          format: media.format || null,
          episodeMinutes: Number(media.duration) > 0 ? Number(media.duration) : null,
          episodes: Number(media.episodes) > 0 ? Number(media.episodes) : 0,
          rating: media.averageScore ? Math.round((media.averageScore / 10) * 10) / 10 : null,
          synopsis: rawDesc ? (rawDesc.length > 300 ? rawDesc.slice(0, 300) + '...' : rawDesc) : '',
          imageUrl: media.coverImage?.large || media.coverImage?.medium || null,
          malId: media.idMal || null,
          anilistId: media.id || null,
          source: 'AniList',
          year: Number(media.seasonYear) > 0 ? Number(media.seasonYear) : null,
        };
      }
    }
  } catch (err: any) {
    if (err?.name !== 'AbortError') {
      console.warn(`AniList fetch error for "${cleanQ}":`, err?.message || err);
    }
  } finally {
    clearTimeout(timer);
  }
  return null;
}

/** Fallback: Jikan (MyAnimeList) */
async function fetchJikanOnly(searchQuery: string): Promise<AnimeFetchResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const jikanUrl = `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(searchQuery)}&limit=1`;
    const jikanRes = await fetch(jikanUrl, { signal: controller.signal });
    if (jikanRes.ok) {
      const jData = await jikanRes.json();
      if (jData.data && jData.data.length > 0) {
        const item = jData.data[0];
        return {
          nameEn: item.title_english || item.title || searchQuery,
          format: item.type || null,
          episodeMinutes: parseRuntimeMinutes(item.duration),
          episodes: Number(item.episodes) > 0 ? Number(item.episodes) : 0,
          rating: item.score || null,
          synopsis: item.synopsis ? item.synopsis.slice(0, 300) + '...' : '',
          imageUrl: item.images?.jpg?.large_image_url || item.images?.jpg?.image_url || null,
          malId: item.mal_id || null,
          anilistId: null,
          source: 'Jikan',
          year: Number(item.year) > 0 ? Number(item.year) : null,
        };
      }
    }
  } catch (e: any) {
    if (e?.name !== 'AbortError') {
      console.warn(`Jikan fetch notice for "${searchQuery}":`, e?.message || e);
    }
  } finally {
    clearTimeout(timer);
  }
  return null;
}

/** جلب بيانات عمل: AniList أولاً، ثم Jikan (MyAnimeList) كاحتياطي */
export async function fetchJikanAnime(query: string): Promise<AnimeFetchResult | null> {
  const searchQuery = cleanSearchQuery(query);
  if (!searchQuery) return null;

  const anilist = await fetchAniList(searchQuery);
  if (anilist) return anilist;

  const jikan = await fetchJikanOnly(searchQuery);
  if (jikan) return jikan;

  // Kitsu fallback
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(
      `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(searchQuery)}&page[limit]=1&sort=-userCount`,
      { headers: { Accept: 'application/vnd.api+json' }, signal: controller.signal }
    );
    if (res.ok) {
      const json = await res.json();
      const first = json?.data?.[0];
      const attr = first?.attributes;
      if (attr) {
        const desc = typeof attr.synopsis === 'string' ? attr.synopsis.trim() : '';
        const score100 = Number(attr.averageRating);
        const startYear = typeof attr.startDate === 'string' ? Number(attr.startDate.slice(0, 4)) : null;
        return {
          nameEn: attr.titles?.en || attr.titles?.en_jp || attr.canonicalTitle || searchQuery,
          format: attr.subtype ? String(attr.subtype).toUpperCase() : null,
          episodeMinutes: Number(attr.episodeLength) > 0 ? Number(attr.episodeLength) : null,
          episodes: Number(attr.episodeCount) > 0 ? Number(attr.episodeCount) : 0,
          rating: Number.isFinite(score100) && score100 > 0 ? Math.round((score100 / 10) * 10) / 10 : null,
          synopsis: desc ? (desc.length > 300 ? desc.slice(0, 300) + '...' : desc) : '',
          imageUrl: attr.posterImage?.large || attr.posterImage?.medium || null,
          malId: null,
          anilistId: null,
          source: 'Kitsu',
          year: startYear && startYear > 1900 ? startYear : null,
        };
      }
    }
  } catch (err: any) {
    if (err?.name !== 'AbortError') {
      console.warn(`Kitsu fallback error for "${searchQuery}":`, err?.message || err);
    }
  } finally {
    clearTimeout(timer);
  }
  return null;
}

export interface AnimeSearchItem {
  nameAr: string;
  nameEn: string;
  source: 'AniList' | 'Jikan' | 'Kitsu';
  format: string | null;
  status: string | null;
  year: number | null;
  genres: string[];
  episodes: number;
  episodeMinutes: number | null;
  synopsis: string;
  rating: number | null;
  imageUrl: string | null;
  malId: number | null;
  anilistId: number | null;
}

const serverSearchCache = new Map<string, { value: AnimeSearchItem[]; expiresAt: number }>();
const SERVER_SEARCH_TTL_MS = 5 * 60 * 1000;

/** بحث متعدد النتائج من الخادم: AniList أولاً → Jikan (MAL) → Kitsu مع كاش 5 دقائق */
export async function searchAnimeList(query: string): Promise<AnimeSearchItem[]> {
  const cleanQ = cleanSearchQuery(query);
  if (!cleanQ) return [];
  const cacheKey = cleanQ.toLowerCase();
  const cached = serverSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  // 1. Primary: AniList GraphQL
  {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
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
      const res = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: gql, variables: { search: cleanQ } }),
        signal: controller.signal,
      });
      if (res.ok) {
        const data = await res.json();
        const list = data?.data?.Page?.media;
        if (Array.isArray(list) && list.length > 0) {
          const mapped: AnimeSearchItem[] = list.map((m: any) => {
            const rawDesc = String(m.description || '').replace(/<[^>]*>/g, '').trim();
            return {
              nameAr: m.title?.romaji || m.title?.english || cleanQ,
              nameEn: m.title?.english || m.title?.romaji || cleanQ,
              source: 'AniList',
              format: m.format || null,
              status: m.status || null,
              year: Number(m.seasonYear) > 0 ? Number(m.seasonYear) : null,
              genres: Array.isArray(m.genres) ? m.genres.slice(0, 4) : [],
              episodes: Number(m.episodes) > 0 ? Number(m.episodes) : 0,
              episodeMinutes: Number(m.duration) > 0 ? Number(m.duration) : null,
              synopsis: rawDesc ? (rawDesc.length > 180 ? rawDesc.slice(0, 180) + '...' : rawDesc) : 'لا يوجد وصف.',
              rating: m.averageScore ? Math.round((m.averageScore / 10) * 10) / 10 : null,
              imageUrl: m.coverImage?.large || m.coverImage?.medium || null,
              malId: m.idMal || null,
              anilistId: m.id || null,
            };
          });
          serverSearchCache.set(cacheKey, { value: mapped, expiresAt: Date.now() + SERVER_SEARCH_TTL_MS });
          return mapped;
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn(`AniList server search error for "${cleanQ}":`, err?.message || err);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  // 2. Fallback: Jikan (MyAnimeList)
  {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(cleanQ)}&limit=8`, {
        signal: controller.signal,
      });
      if (res.ok) {
        const result = await res.json();
        if (Array.isArray(result?.data) && result.data.length > 0) {
          const mapped: AnimeSearchItem[] = result.data.map((anime: any) => ({
            nameAr: anime.title || cleanQ,
            nameEn: anime.title_english || anime.title || cleanQ,
            source: 'Jikan',
            format: anime.type || null,
            status: anime.status || null,
            year: Number(anime.year) > 0 ? Number(anime.year) : null,
            genres: Array.isArray(anime.genres)
              ? anime.genres.map((g: any) => g.name).filter(Boolean).slice(0, 4)
              : [],
            episodes: Number(anime.episodes) > 0 ? Number(anime.episodes) : 0,
            episodeMinutes: parseRuntimeMinutes(anime.duration),
            synopsis: anime.synopsis ? (anime.synopsis.slice(0, 180) + '...') : 'لا يوجد وصف.',
            rating: anime.score ? Math.round(anime.score * 10) / 10 : null,
            imageUrl: anime.images?.jpg?.image_url || null,
            malId: anime.mal_id || null,
            anilistId: null,
          }));
          serverSearchCache.set(cacheKey, { value: mapped, expiresAt: Date.now() + SERVER_SEARCH_TTL_MS });
          return mapped;
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn(`Jikan server search error for "${cleanQ}":`, err?.message || err);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  // 3. Fallback: Kitsu
  {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(
        `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(cleanQ)}&page[limit]=6&sort=-userCount`,
        { headers: { Accept: 'application/vnd.api+json' }, signal: controller.signal }
      );
      if (res.ok) {
        const json = await res.json();
        const list = json?.data;
        if (Array.isArray(list) && list.length > 0) {
          const mapped: AnimeSearchItem[] = list.map((entry: any) => {
            const attr = entry?.attributes || {};
            const desc = typeof attr.synopsis === 'string' ? attr.synopsis.trim() : '';
            const score100 = Number(attr.averageRating);
            const startYear = typeof attr.startDate === 'string' ? Number(attr.startDate.slice(0, 4)) : null;
            return {
              nameAr: attr.titles?.en_jp || attr.canonicalTitle || cleanQ,
              nameEn: attr.titles?.en || attr.titles?.en_jp || attr.canonicalTitle || cleanQ,
              source: 'Kitsu',
              format: attr.subtype ? String(attr.subtype).toUpperCase() : null,
              status: attr.status || null,
              year: startYear && startYear > 1900 ? startYear : null,
              genres: [],
              episodes: Number(attr.episodeCount) > 0 ? Number(attr.episodeCount) : 0,
              episodeMinutes: Number(attr.episodeLength) > 0 ? Number(attr.episodeLength) : null,
              synopsis: desc ? (desc.length > 180 ? desc.slice(0, 180) + '...' : desc) : 'لا يوجد وصف.',
              rating: Number.isFinite(score100) && score100 > 0 ? Math.round((score100 / 10) * 10) / 10 : null,
              imageUrl: attr.posterImage?.medium || attr.posterImage?.large || null,
              malId: null,
              anilistId: null,
            };
          });
          serverSearchCache.set(cacheKey, { value: mapped, expiresAt: Date.now() + SERVER_SEARCH_TTL_MS });
          return mapped;
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn(`Kitsu server search error for "${cleanQ}":`, err?.message || err);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return [];
}
