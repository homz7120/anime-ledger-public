/**
 * عميل بحث المانجا عبر خادم التطبيق أولاً، مع احتياطي مباشر إلى AniList GraphQL.
 */
import type { MangaAuthorInfo, MangaSearchResult } from '../types';

function extractAuthors(edges: unknown): MangaAuthorInfo[] {
  if (!Array.isArray(edges)) return [];
  const valid = edges
    .filter((edge: any) => edge?.node?.name?.full)
    .map((edge: any) => ({
      nameEn: String(edge.node.name.full).trim(),
      nameJp: typeof edge.node.name.native === 'string' && edge.node.name.native.trim()
        ? edge.node.name.native.trim()
        : null,
      anilistStaffId: Number.isFinite(Number(edge.node.id)) ? Number(edge.node.id) : null,
      role: typeof edge.role === 'string' ? edge.role.trim() : null,
    }));
  const preferred = valid.filter(a => /story|art|original|author|creator/i.test(a.role || ''));
  return (preferred.length > 0 ? preferred : valid).slice(0, 4);
}

async function searchAniListMangaDirect(query: string): Promise<MangaSearchResult[]> {
  const gql = `query ($search: String) {
    Page(perPage: 10) {
      media(search: $search, type: MANGA, isAdult: false) {
        id idMal format status chapters volumes averageScore genres
        startDate { year }
        title { romaji english native }
        description(asHtml: false)
        coverImage { large medium }
        staff(perPage: 8) {
          edges {
            role
            node { id name { full native } }
          }
        }
      }
    }
  }`;

  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: gql, variables: { search: query } }),
  });
  if (!res.ok) return [];
  const json = await res.json();
  const list: any[] = Array.isArray(json?.data?.Page?.media) ? json.data.Page.media : [];
  return list.map(m => ({
    nameAr: m.title?.english || m.title?.romaji || query,
    nameEn: m.title?.english || m.title?.romaji || query,
    nameJp: m.title?.native || null,
    chapters: Number(m.chapters) > 0 ? Number(m.chapters) : 0,
    volumes: Number(m.volumes) > 0 ? Number(m.volumes) : null,
    synopsis: String(m.description || '').replace(/<[^>]*>/g, '').trim().slice(0, 600) || 'لا يتوفر وصف موثوق حالياً.',
    rating: m.averageScore ? Math.round((m.averageScore / 10) * 10) / 10 : null,
    imageUrl: m.coverImage?.large || m.coverImage?.medium || null,
    malId: m.idMal ? Number(m.idMal) : null,
    anilistId: m.id ? Number(m.id) : null,
    year: m.startDate?.year ? Number(m.startDate.year) : null,
    genres: Array.isArray(m.genres) ? m.genres.slice(0, 6) : [],
    status: typeof m.status === 'string' ? m.status : null,
    format: typeof m.format === 'string' ? m.format : null,
    authors: extractAuthors(m.staff?.edges),
    source: 'AniList',
  }));
}

export async function searchManga(query: string): Promise<MangaSearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  try {
    const res = await fetch(`/api/manga/search?q=${encodeURIComponent(q)}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.results) && data.results.length > 0) {
        return data.results;
      }
    }
  } catch {
    // Fallback to direct AniList browser call
  }
  return searchAniListMangaDirect(q).catch(() => []);
}
