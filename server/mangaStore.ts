/**
 * مخزن وخدمة بحث المانجا المعزولة تماماً عن سجل الأنمي.
 * تحفظ قائمة المانجا في Supabase داخل نفس جدول anime_ledgers بمفتاح مستقل تماماً (manga_u_<hash>)
 * دون لمس سجل الأنمي (u_<hash>)، مع حفظ احتياطي محلي في ملف منفصل.
 */
import fs from 'fs/promises';
import path from 'path';
import { hashUserId } from './auth';
import { getSupabaseConfig } from './cloudAccounts';
import { assertSupabaseOk, parseSupabaseJson, supabaseFetch, SupabaseUpstreamError } from './supabaseFetch';
import type { MangaAuthorInfo, MangaSearchResult } from '../src/types';

export interface StoredMangaLedger {
  mangaList: unknown[];
  updatedAt: string;
}

function getBaseDataDir(): string {
  const custom = process.env.LEDGER_DATA_PATH?.trim();
  return custom ? path.dirname(path.resolve(custom)) : path.join(process.cwd(), 'data');
}

export function getMangaLedgerFilePath(userId?: string | null): string {
  const baseDir = getBaseDataDir();
  if (userId && userId.trim()) {
    return path.join(baseDir, 'ledgers', `manga_u_${hashUserId(userId.trim())}.json`);
  }
  return path.join(baseDir, 'manga-ledger.json');
}

export async function readMangaStore(userId?: string | null): Promise<StoredMangaLedger | null> {
  const sb = getSupabaseConfig();
  if (sb && userId && userId.trim()) {
    const key = `manga_u_${hashUserId(userId.trim())}`;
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
    await assertSupabaseOk(res, 'manga ledger read');
    const rows = await parseSupabaseJson<Array<{ anime_list?: unknown; updated_at?: unknown }>>(
      res,
      'manga ledger read'
    );
    if (!Array.isArray(rows)) {
      throw new SupabaseUpstreamError('Supabase manga ledger read returned an invalid response.', 502);
    }
    if (rows.length === 0) return null;
    if (!Array.isArray(rows[0]?.anime_list)) {
      throw new SupabaseUpstreamError('Supabase manga ledger row contains an invalid manga list.', 502);
    }
    return {
      mangaList: rows[0].anime_list,
      updatedAt: typeof rows[0].updated_at === 'string' ? rows[0].updated_at : new Date().toISOString(),
    };
  }

  const filePath = getMangaLedgerFilePath(userId);
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.mangaList)) return null;
    return {
      mangaList: parsed.mangaList,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch (err: any) {
    if (err?.code === 'ENOENT') return null;
    throw err;
  }
}

export async function writeMangaStore(
  mangaList: unknown[],
  updatedAt = new Date().toISOString(),
  userId?: string | null
): Promise<StoredMangaLedger> {
  const sb = getSupabaseConfig();
  if (sb && userId && userId.trim()) {
    const key = `manga_u_${hashUserId(userId.trim())}`;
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
        anime_list: mangaList,
        updated_at: updatedAt,
      }),
    });
    await assertSupabaseOk(res, 'manga ledger write');
    return { mangaList, updatedAt };
  }

  const filePath = getMangaLedgerFilePath(userId);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const payload: StoredMangaLedger = { mangaList, updatedAt };
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tempPath, JSON.stringify(payload, null, 2), 'utf-8');
  await fs.rename(tempPath, filePath);
  return payload;
}

function cleanDescription(raw: unknown): string {
  return String(raw || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+\n/g, '\n')
    .trim()
    .slice(0, 600);
}

function extractAniListMangaAuthors(edges: unknown): MangaAuthorInfo[] {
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
  const chosen = preferred.length > 0 ? preferred : valid.slice(0, 2);
  const seen = new Set<string>();
  const result: MangaAuthorInfo[] = [];
  for (const author of chosen) {
    const key = author.nameEn.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(author);
    if (result.length >= 4) break;
  }
  return result;
}

async function searchAniListManga(query: string): Promise<MangaSearchResult[]> {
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
            node {
              id
              name { full native }
            }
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
      body: JSON.stringify({ query: gql, variables: { search: query } }),
      signal: controller.signal,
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
      synopsis: cleanDescription(m.description) || 'لا يتوفر وصف موثوق حالياً.',
      rating: m.averageScore ? Math.round((m.averageScore / 10) * 10) / 10 : null,
      imageUrl: m.coverImage?.large || m.coverImage?.medium || null,
      malId: m.idMal ? Number(m.idMal) : null,
      anilistId: m.id ? Number(m.id) : null,
      year: m.startDate?.year ? Number(m.startDate.year) : null,
      genres: Array.isArray(m.genres) ? m.genres.slice(0, 6) : [],
      status: typeof m.status === 'string' ? m.status : null,
      format: typeof m.format === 'string' ? m.format : null,
      authors: extractAniListMangaAuthors(m.staff?.edges),
      source: 'AniList',
    }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchJikanManga(query: string): Promise<MangaSearchResult[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(query)}&limit=10&sfw=true`,
      { headers: { Accept: 'application/json' }, signal: controller.signal }
    );
    if (!res.ok) return [];
    const json = await res.json();
    const list: any[] = Array.isArray(json?.data) ? json.data : [];
    return list.map(m => ({
      nameAr: m.title_english || m.title || query,
      nameEn: m.title_english || m.title || query,
      nameJp: typeof m.title_japanese === 'string' ? m.title_japanese : null,
      chapters: Number(m.chapters) > 0 ? Number(m.chapters) : 0,
      volumes: Number(m.volumes) > 0 ? Number(m.volumes) : null,
      synopsis: cleanDescription(m.synopsis) || 'لا يتوفر وصف موثوق حالياً.',
      rating: m.score ? Math.round(Number(m.score) * 10) / 10 : null,
      imageUrl: m.images?.jpg?.large_image_url || m.images?.jpg?.image_url || null,
      malId: m.mal_id ? Number(m.mal_id) : null,
      anilistId: null,
      year: m.published?.prop?.from?.year ? Number(m.published.prop.from.year) : null,
      genres: Array.isArray(m.genres) ? m.genres.map((g: any) => g.name).filter(Boolean).slice(0, 6) : [],
      status: typeof m.status === 'string' ? m.status : null,
      format: typeof m.type === 'string' ? m.type : null,
      authors: Array.isArray(m.authors)
        ? m.authors
            .filter((a: any) => typeof a?.name === 'string' && a.name.trim())
            .slice(0, 4)
            .map((a: any) => ({
              nameEn: String(a.name).includes(',')
                ? String(a.name).split(',').map((p: string) => p.trim()).reverse().join(' ')
                : String(a.name).trim(),
              nameJp: null,
              anilistStaffId: null,
              role: 'Author',
            }))
        : [],
      source: 'Jikan',
    }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function searchMangaList(query: string): Promise<MangaSearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  const anilist = await searchAniListManga(q);
  if (anilist.length > 0) return anilist;
  return searchJikanManga(q);
}
