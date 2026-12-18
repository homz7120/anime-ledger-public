/**
 * عميل Kitsu API للاستعلام عن الأنميات وجدول البث المباشر.
 * - واجهة REST عامة ومجانية لا تتطلب مفاتيح API.
 * - مع فلترة مشددة للمحتوى الآمن واستبعاد تام لأي تصنيف منحرف أو 18+ (G, PG, R فقط).
 */

export interface KitsuAnime {
  id: string;
  name: string;
  nameEn: string;
  nameJp?: string;
  synopsis: string;
  status: 'current' | 'finished' | 'upcoming' | 'unapproved' | string;
  episodes: number | null;
  posterUrl: string | null;
  bannerUrl: string | null;
  averageRating: number | null; // e.g. 78.5 out of 100
  startDate: string | null;
  endDate: string | null;
  subtype: string | null; // TV, movie, OVA, etc.
  ageRating?: string | null;
}

const KITSU_BASE = 'https://kitsu.io/api/edge';

/**
 * فحص استبعاد التصنيف المنحرف أو الإباحي لضمان خلو النتائج من Ecchi / Hentai / 18+
 */
export function isKitsuDeviantOrAdult(item: any): boolean {
  const attr = item?.attributes || {};
  const ageRating = (attr.ageRating || '').toUpperCase();
  const guide = (attr.ageRatingGuide || '').toLowerCase();
  const subtype = (attr.subtype || '').toLowerCase();
  const nsfw = attr.nsfw;

  if (nsfw === true) return true;
  if (ageRating === 'R18' || ageRating === 'RX') return true;
  if (subtype === 'hentai') return true;
  if (guide.includes('hentai') || guide.includes('ecchi') || guide.includes('nudity') || guide.includes('erotica')) {
    return true;
  }

  const text = `${attr.canonicalTitle || ''} ${attr.synopsis || ''}`.toLowerCase();
  if (/\b(hentai|ecchi|r-18|xxx|eroge)\b/i.test(text)) {
    return true;
  }

  return false;
}

function parseKitsuItem(item: any): KitsuAnime {
  const attr = item?.attributes || {};
  const titles = attr.titles || {};
  const nameEn = titles.en || titles.en_jp || attr.canonicalTitle || '';
  const name = attr.canonicalTitle || nameEn;
  const nameJp = titles.ja_jp || undefined;

  let rating: number | null = null;
  if (attr.averageRating) {
    const parsed = parseFloat(attr.averageRating);
    if (!isNaN(parsed)) {
      rating = Math.round((parsed / 10) * 10) / 10;
    }
  }

  return {
    id: String(item.id),
    name,
    nameEn,
    nameJp,
    synopsis: attr.synopsis || '',
    status: attr.status || 'unknown',
    episodes: attr.episodeCount ?? null,
    posterUrl: attr.posterImage?.small || attr.posterImage?.medium || attr.posterImage?.original || null,
    bannerUrl: attr.coverImage?.original || attr.coverImage?.large || null,
    averageRating: rating,
    startDate: attr.startDate || null,
    endDate: attr.endDate || null,
    subtype: attr.subtype || 'TV',
    ageRating: attr.ageRatingGuide || attr.ageRating || null,
  };
}

/**
 * البحث عن أنمي بالاسم عبر Kitsu API مع فلترة المحتوى الآمن
 */
export async function searchKitsuAnime(query: string, signal?: AbortSignal): Promise<KitsuAnime[]> {
  try {
    const cleanQuery = query.replace(/\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, '').trim();
    const encoded = encodeURIComponent(cleanQuery || query);
    // استبعاد R18 وجلب المحتوى الآمن
    const url = `${KITSU_BASE}/anime?filter[text]=${encoded}&filter[ageRating]=G,PG,R&page[limit]=10`;

    const res = await fetch(url, {
      headers: {
        Accept: 'application/vnd.api+json',
        'Content-Type': 'application/vnd.api+json',
      },
      signal,
    });

    if (!res.ok) return [];
    const json = await res.json();
    if (!json?.data || !Array.isArray(json.data)) return [];

    return json.data
      .filter((item: any) => !isKitsuDeviantOrAdult(item))
      .map(parseKitsuItem);
  } catch {
    return [];
  }
}

/**
 * جلب الأعمال التي تُعرض حالياً عبر Kitsu API مع فلترة المحتوى الآمن
 */
export async function fetchKitsuAiring(limit = 30, signal?: AbortSignal): Promise<KitsuAnime[]> {
  try {
    // استبعاد R18 وجلب التصنيفات العامة فقط
    const url = `${KITSU_BASE}/anime?filter[status]=current&filter[ageRating]=G,PG,R&sort=-userCount&page[limit]=${limit}`;
    const res = await fetch(url, {
      headers: {
        Accept: 'application/vnd.api+json',
        'Content-Type': 'application/vnd.api+json',
      },
      signal,
    });

    if (!res.ok) return [];
    const json = await res.json();
    if (!json?.data || !Array.isArray(json.data)) return [];

    return json.data
      .filter((item: any) => !isKitsuDeviantOrAdult(item))
      .map(parseKitsuItem);
  } catch {
    return [];
  }
}

/**
 * جلب تفاصيل أول نتيجة مطابقة من Kitsu
 */
export async function fetchKitsuAnimeDetails(title: string, signal?: AbortSignal): Promise<KitsuAnime | null> {
  const results = await searchKitsuAnime(title, signal);
  if (results.length === 0) return null;
  return results[0];
}
