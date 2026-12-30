/**
 * عميل AniList GraphQL لفحص المواسم الجديدة.
 * - يجمع عدة أعمال في طلب واحد (aliases) لتقليل عدد الطلبات.
 * - يحترم حد الطلبات (حالياً ~30 طلب/دقيقة) ويعيد المحاولة عند 429.
 */
import { AniListTag, AnimeSeasonProgress } from '../types';
import { isBlockedAdultContent, type ContentFilterOverrides } from '../lib/contentFilter';
import {
  AniListNode,
  SeasonInfo,
  analyzeSeasons,
  attachRelations,
  collectSequels,
  fuzzyDateToString,
  pickBestMatch,
} from '../lib/seasons';

const ENDPOINT = 'https://graphql.anilist.co';
const SEARCH_BATCH_SIZE = 5;
const ID_BATCH_SIZE = 10;
const RELATIONS_BATCH_SIZE = 10;
const MIN_INTERVAL_MS = 700; // ~85 طلب/دقيقة افتراضياً مع تباطؤ تلقائي عند الاقتراب من الحد
const DEGRADED_INTERVAL_MS = 2100;
const MAX_FOLLOW_UP_ROUNDS = 6;

const NODE_FIELDS =
  'id title{romaji english} format status startDate{year month day} episodes duration nextAiringEpisode{episode airingAt} siteUrl';

const relationsFragment = (depth: number): string =>
  depth <= 0 ? '' : ` relations{ edges{ relationType node{ ${NODE_FIELDS}${relationsFragment(depth - 1)} } } }`;

/** عمق 2: العمل + جزءان لاحقان في نفس الطلب، والباقي بطلبات متابعة */
const TREE_FIELDS = `${NODE_FIELDS} popularity synonyms${relationsFragment(2)}`;

export interface SeasonCheckTarget {
  key: number; // معرّف العمل في السجل
  title: string; // الاسم الإنجليزي/الروماجي للبحث
  anilistId?: number | null;
  malId?: number | null;
}

export interface SeasonCheckResult {
  key: number;
  info: SeasonInfo;
  parts: AnimeSeasonProgress[];
}

const SERIES_FORMATS = new Set(['TV', 'TV_SHORT', 'ONA']);
const DETAIL_FORMATS = new Set(['TV', 'TV_SHORT', 'ONA', 'OVA', 'MOVIE', 'SPECIAL']);

function toSeasonProgressRows(root: AniListNode | null): AnimeSeasonProgress[] {
  if (!root) return [];
  const sequels = collectSequels(root).sequels;
  const unique = new Map<number, AniListNode>();
  for (const node of [root, ...sequels]) {
    if (!node || unique.has(node.id)) continue;
    if (node !== root && node.format && !DETAIL_FORMATS.has(node.format)) continue;
    unique.set(node.id, node);
  }
  const nodes = [...unique.values()].sort((a, b) => {
    const dateA = a.startDate?.year
      ? a.startDate.year * 10000 + (a.startDate.month || 1) * 100 + (a.startDate.day || 1)
      : Number.MAX_SAFE_INTEGER;
    const dateB = b.startDate?.year
      ? b.startDate.year * 10000 + (b.startDate.month || 1) * 100 + (b.startDate.day || 1)
      : Number.MAX_SAFE_INTEGER;
    return dateA - dateB || (a.id - b.id);
  });

  return nodes.map(node => {
    const format = node.format || 'TV';
    const rawEpisodes = Number(node.episodes);
    const episodes = Number.isFinite(rawEpisodes) && rawEpisodes > 0
      ? Math.trunc(rawEpisodes)
      : format === 'MOVIE' || format === 'SPECIAL' || format === 'OVA' ? 1 : 0;
    let releasedEpisodes: number | null = null;
    if (node.status === 'FINISHED') {
      releasedEpisodes = episodes > 0 ? episodes : null;
    } else if (node.status === 'NOT_YET_RELEASED') {
      releasedEpisodes = 0;
    } else if (node.status === 'RELEASING') {
      // AniList episode total can be projected while a season airs. Without nextAiringEpisode,
      // the count is unknown (not zero, and not the projected season total).
      releasedEpisodes = node.nextAiringEpisode?.episode
        ? Math.max(0, Math.min(episodes || Number.MAX_SAFE_INTEGER, node.nextAiringEpisode.episode - 1))
        : null;
    }

    return {
      key: `anilist:${node.id}`,
      anilistId: node.id,
      title: node.title.english || node.title.romaji || `جزء ${node.id}`,
      format: node.format,
      startDate: fuzzyDateToString(node.startDate),
      status: node.status,
      episodes,
      releasedEpisodes,
      episodeMinutes: Number(node.duration) > 0 ? Number(node.duration) : null,
      watchedEpisodes: 0,
      includeInSeriesTotal: SERIES_FORMATS.has(format) || (node === root && !node.format),
      source: 'AniList',
      siteUrl: node.siteUrl || null,
      nextEpisode: node.nextAiringEpisode?.episode ?? null,
      nextAiringAt: node.nextAiringEpisode?.airingAt ?? null,
    };
  });
}

async function completeSeriesRelations(
  client: AniListClient,
  roots: Map<number, AniListNode | null>,
  signal?: AbortSignal,
  known: Map<number, AniListNode> = new Map(),
): Promise<void> {
  // ربط العقد المعروفة مسبقاً (من دفعات سابقة) قبل إرسال أي طلبات إضافية
  roots.forEach(root => {
    if (!root) return;
    if (!known.has(root.id)) known.set(root.id, root);
    attachRelations(root, known);
  });

  for (let round = 0; round < MAX_FOLLOW_UP_ROUNDS; round++) {
    if (signal?.aborted) return;
    const pending = new Set<number>();
    roots.forEach(root => root && collectSequels(root).unresolvedIds.forEach(id => pending.add(id)));
    if (pending.size === 0) return;
    const ids = [...pending].filter(id => !known.has(id));
    if (ids.length === 0) {
      roots.forEach(root => root && attachRelations(root, known));
      return;
    }
    try {
      const fetched = await client.fetchRelations(ids, signal);
      fetched.forEach((node, id) => known.set(id, node));
      roots.forEach(root => root && attachRelations(root, known));
      const missing = [...pending].filter(id => !known.has(id));
      if (missing.length) {
        missing.forEach(id => known.set(id, { relations: null } as unknown as AniListNode));
        roots.forEach(root => root && attachRelations(root, known));
      }
    } catch (error) {
      if ((error as any)?.name === 'AbortError') throw error;
      return;
    }
  }
}

/** جلب تفصيل مواسم وعناصر عمل واحد من AniList، لاستخدام محرر تقدم المواسم. */
export async function fetchAnimeSeasonProgress(
  target: SeasonCheckTarget,
  opts: { client?: AniListClient; signal?: AbortSignal } = {},
): Promise<AnimeSeasonProgress[]> {
  const client = opts.client || new AniListClient();
  const roots = await client.fetchRoots([target], opts.signal);
  const root = roots.get(target.key) ?? null;
  if (!root) return [];
  const one = new Map<number, AniListNode | null>([[target.key, root]]);
  await completeSeriesRelations(client, one, opts.signal);
  return toSeasonProgressRows(root);
}

type FetchLike = typeof fetch;

export class AniListClient {
  private lastRequestAt = 0;
  private adaptiveIntervalMs: number;

  constructor(
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
    private readonly minIntervalMs = MIN_INTERVAL_MS,
    private readonly sleep: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms))
  ) {
    this.adaptiveIntervalMs = minIntervalMs;
  }

  private async throttle() {
    const interval = Math.max(this.minIntervalMs, this.adaptiveIntervalMs);
    const wait = this.lastRequestAt + interval - Date.now();
    if (wait > 0) await this.sleep(wait);
    this.lastRequestAt = Date.now();
  }

  private updateRateLimitFromHeaders(res: Response) {
    const remainingHeader = res.headers?.get?.('X-RateLimit-Remaining');
    if (remainingHeader === null || remainingHeader === undefined || remainingHeader === '') return;
    const remaining = Number(remainingHeader);
    if (!Number.isFinite(remaining)) return;
    if (remaining <= 5) {
      this.adaptiveIntervalMs = Math.max(this.minIntervalMs, DEGRADED_INTERVAL_MS);
    } else if (remaining <= 15) {
      this.adaptiveIntervalMs = Math.max(this.minIntervalMs, 1200);
    } else {
      this.adaptiveIntervalMs = this.minIntervalMs;
    }
  }

  async query<T = any>(
    query: string,
    signal?: AbortSignal,
    variables?: Record<string, unknown>
  ): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      await this.throttle();
      const res = await this.fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(variables ? { query, variables } : { query }),
        signal,
      });

      this.updateRateLimitFromHeaders(res);

      if (res.status === 429) {
        this.adaptiveIntervalMs = Math.max(this.minIntervalMs, DEGRADED_INTERVAL_MS);
        const retryAfter = Number(res.headers.get('Retry-After')) || 60;
        await this.sleep(Math.min(retryAfter, 90) * 1000);
        continue;
      }
      if (res.status >= 500) {
        await this.sleep(2000 * (attempt + 1));
        continue;
      }

      const json = await res.json();
      // AniList يرجع 404 مع errors إذا لم يجد id معيّن — نعيد البيانات الجزئية
      if (json?.data) return json.data as T;
      throw new Error(json?.errors?.[0]?.message || `AniList HTTP ${res.status}`);
    }
    throw new Error('AniList: تجاوز عدد المحاولات');
  }

  /** يجلب شجرة العمل (بالبحث بالاسم أو بالمعرّف) لمجموعة أعمال في طلب واحد */
  async fetchRoots(targets: SeasonCheckTarget[], signal?: AbortSignal): Promise<Map<number, AniListNode | null>> {
    const parts = targets.map((t, i) => {
      if (t.anilistId) return `a${i}: Media(id:${Number(t.anilistId)}, type:ANIME){ ${TREE_FIELDS} }`;
      if (t.malId) return `a${i}: Media(idMal:${Number(t.malId)}, type:ANIME){ ${TREE_FIELDS} }`;
      return `a${i}: Page(perPage:4){ media(search:${JSON.stringify(t.title)}, type:ANIME, sort:SEARCH_MATCH){ ${TREE_FIELDS} } }`;
    });
    const data = await this.query<Record<string, any>>(`query { ${parts.join(' ')} }`, signal);

    const out = new Map<number, AniListNode | null>();
    targets.forEach((t, i) => {
      const entry = data?.[`a${i}`];
      if (!entry) return out.set(t.key, null);
      if (Array.isArray(entry.media)) return out.set(t.key, pickBestMatch(t.title, entry.media));
      out.set(t.key, entry as AniListNode);
    });
    return out;
  }

  /** يجلب علاقات عُقد لم تكتمل شجرتها */
  async fetchRelations(ids: number[], signal?: AbortSignal): Promise<Map<number, AniListNode>> {
    const out = new Map<number, AniListNode>();
    // Media(id:...) بدون Page منخفض التعقيد، لذا يمكن جلب 10 عقد في الطلب الواحد ضمن حد 500
    for (let i = 0; i < ids.length; i += RELATIONS_BATCH_SIZE) {
      const chunk = ids.slice(i, i + RELATIONS_BATCH_SIZE);
      const parts = chunk.map((id, j) => `n${j}: Media(id:${id}){ ${NODE_FIELDS}${relationsFragment(2)} }`);
      const data = await this.query<Record<string, AniListNode | null>>(`query { ${parts.join(' ')} }`, signal);
      chunk.forEach((id, j) => {
        const node = data?.[`n${j}`];
        if (node) out.set(id, node);
      });
    }
    return out;
  }
}

/** تقسيم الأهداف إلى دفعات: 10 للبحث بالمعرّف و5 للبحث بالاسم */
function buildTargetBatches(targets: SeasonCheckTarget[]): SeasonCheckTarget[][] {
  const idTargets: SeasonCheckTarget[] = [];
  const searchTargets: SeasonCheckTarget[] = [];
  for (const t of targets) {
    if (t.anilistId || t.malId) idTargets.push(t);
    else searchTargets.push(t);
  }
  const batches: SeasonCheckTarget[][] = [];
  for (let i = 0; i < idTargets.length; i += ID_BATCH_SIZE) {
    batches.push(idTargets.slice(i, i + ID_BATCH_SIZE));
  }
  for (let i = 0; i < searchTargets.length; i += SEARCH_BATCH_SIZE) {
    batches.push(searchTargets.slice(i, i + SEARCH_BATCH_SIZE));
  }
  return batches;
}

/**
 * يفحص قائمة أعمال ويعيد حالة المواسم لكل عمل.
 * onResult يُستدعى فور جاهزية نتيجة كل دفعة (لتحديث الواجهة تدريجياً).
 */
export async function checkSeasons(
  targets: SeasonCheckTarget[],
  opts: {
    client?: AniListClient;
    signal?: AbortSignal;
    onResult?: (r: SeasonCheckResult) => void;
    onProgress?: (done: number, total: number) => void;
    now?: () => Date;
  } = {}
): Promise<SeasonCheckResult[]> {
  const client = opts.client || new AniListClient();
  const now = opts.now || (() => new Date());
  const results: SeasonCheckResult[] = [];
  const known = new Map<number, AniListNode>();
  const batches = buildTargetBatches(targets);
  let done = 0;

  for (const batch of batches) {
    if (opts.signal?.aborted) break;

    let roots: Map<number, AniListNode | null>;
    try {
      roots = await client.fetchRoots(batch, opts.signal);
    } catch (err) {
      if ((err as any)?.name === 'AbortError') break;
      // فشل الدفعة كاملة: نتخطاها بدون إيقاف الفحص
      done += batch.length;
      opts.onProgress?.(done, targets.length);
      continue;
    }

    // إكمال سلاسل الأجزاء الطويلة (مثل Bleach / Gintama) مع إعادة استخدام العقد المعروفة
    try {
      await completeSeriesRelations(client, roots, opts.signal, known);
    } catch (err) {
      if ((err as any)?.name === 'AbortError') return results;
    }

    for (const t of batch) {
      const root = roots.get(t.key) ?? null;
      const info = analyzeSeasons(root, now());
      const r = { key: t.key, info, parts: toSeasonProgressRows(root) };
      results.push(r);
      opts.onResult?.(r);
    }
    done += batch.length;
    opts.onProgress?.(done, targets.length);
  }
  return results;
}

/**
 * فحص استبعاد الأعمال الإباحية أو المنحرفة
 */
export function isDeviantOrAdultAnime(
  genres?: string[] | null,
  title?: string | null,
  description?: string | null
): boolean {
  if (genres?.some(genre => /^(ecchi|hentai|erotica|pornographic|adult)$/i.test(genre.trim()))) {
    return true;
  }
  return /(?:^|[^a-z0-9])(?:r[\s-]?18|18\+|ecchi|hentai|erotica|pornographic)(?:$|[^a-z0-9])/i.test(
    `${title || ''} ${description || ''}`
  );
}

import { fetchKitsuAiring, searchKitsuAnime } from './kitsuApi';

export interface AiringMediaItem {
  id: number;
  idMal?: number | null;
  titleRomaji: string;
  titleEn: string;
  titleNative?: string | null;
  format?: string | null;
  status?: string | null;
  episodes?: number | null;
  nextEpisode?: number | null;
  nextAiringAt?: number | null;
  airingDayOfWeek?: number | null;
  airingTimeArabic?: string | null;
  genres: string[];
  averageScore?: number | null;
  popularity?: number | null;
  coverImage?: string | null;
  bannerImage?: string | null;
  synopsis?: string | null;
  siteUrl?: string | null;
}

export interface CleanSearchResult {
  id: number | string;
  idMal?: number | null;
  titleRomaji: string;
  titleEn: string;
  episodes?: number | null;
  coverImage?: string | null;
  synopsis?: string | null;
  averageScore?: number | null;
  genres: string[];
}

function formatAiringTimeArabic(unixSec: number): { day: number; time: string } {
  const d = new Date(unixSec * 1000);
  const day = d.getDay();
  const time = d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  return { day, time };
}

/**
 * جلب قائمة أنميات الموسم الحالي المعروضة مع فلترة المحتوى المنحرف ودعم Kitsu كاحتياطي
 */
export async function fetchAiringSeason(opts?: {
  search?: string;
  genre?: string;
  perPage?: number;
  signal?: AbortSignal;
}): Promise<{ items: AiringMediaItem[]; source: 'anilist' | 'kitsu' }> {
  const perPage = opts?.perPage || 50;
  const query = `
    query ($page: Int, $perPage: Int, $search: String, $genre: String) {
      Page(page: $page, perPage: $perPage) {
        media(
          type: ANIME,
          status: RELEASING,
          search: $search,
          genre: $genre,
          sort: [POPULARITY_DESC]
        ) {
          id
          idMal
          title { romaji english native }
          format
          status
          episodes
          nextAiringEpisode { episode airingAt }
          genres
          averageScore
          popularity
          coverImage { large extraLarge }
          bannerImage
          description
          siteUrl
        }
      }
    }
  `;

  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query,
        variables: {
          page: 1,
          perPage,
          search: opts?.search || undefined,
          genre: opts?.genre || undefined,
        },
      }),
      signal: opts?.signal,
    });

    if (res.ok) {
      const json = await res.json();
      const mediaList = json?.data?.Page?.media || [];
      const items: AiringMediaItem[] = mediaList
        .filter((m: any) => !isDeviantOrAdultAnime(m.genres, m.title?.english || m.title?.romaji, m.description))
        .map((m: any) => {
          let dayOfWeek: number | null = null;
          let timeAr: string | null = null;
          if (m.nextAiringEpisode?.airingAt) {
            const parsed = formatAiringTimeArabic(m.nextAiringEpisode.airingAt);
            dayOfWeek = parsed.day;
            timeAr = parsed.time;
          }
          return {
            id: m.id,
            idMal: m.idMal,
            titleRomaji: m.title?.romaji || m.title?.english || '',
            titleEn: m.title?.english || m.title?.romaji || '',
            titleNative: m.title?.native,
            format: m.format,
            status: m.status,
            episodes: m.episodes,
            nextEpisode: m.nextAiringEpisode?.episode,
            nextAiringAt: m.nextAiringEpisode?.airingAt,
            airingDayOfWeek: dayOfWeek,
            airingTimeArabic: timeAr,
            genres: m.genres || [],
            averageScore: m.averageScore,
            popularity: m.popularity,
            coverImage: m.coverImage?.extraLarge || m.coverImage?.large,
            bannerImage: m.bannerImage,
            synopsis: (m.description || '').replace(/<[^>]*>/g, '').trim(),
            siteUrl: m.siteUrl,
          };
        });

      return { items, source: 'anilist' };
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
  }

  // Fallback to Kitsu
  try {
    const kitsuList = await fetchKitsuAiring(perPage, opts?.signal);
    const items: AiringMediaItem[] = kitsuList.map((k, idx) => ({
      id: Number(k.id) || 900000 + idx,
      titleRomaji: k.name,
      titleEn: k.nameEn || k.name,
      titleNative: k.nameJp,
      format: k.subtype || 'TV',
      status: 'RELEASING',
      episodes: k.episodes,
      genres: [],
      averageScore: k.averageRating ? k.averageRating * 10 : null,
      coverImage: k.posterUrl,
      bannerImage: k.bannerUrl,
      synopsis: k.synopsis,
    }));
    return { items, source: 'kitsu' };
  } catch {
    return { items: [], source: 'anilist' };
  }
}

/**
 * البحث الفوري النظيف عن أي أنمي عبر AniList مع دعم Kitsu كاحتياطي
 */
export async function searchCleanAnime(
  queryStr: string,
  limit = 8,
  signal?: AbortSignal
): Promise<CleanSearchResult[]> {
  const q = queryStr.trim();
  if (!q) return [];

  const query = `
    query ($search: String, $perPage: Int) {
      Page(page: 1, perPage: $perPage) {
        media(type: ANIME, search: $search, sort: [POPULARITY_DESC]) {
          id
          idMal
          title { romaji english }
          episodes
          coverImage { large extraLarge }
          description
          averageScore
          genres
        }
      }
    }
  `;

  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables: { search: q, perPage: limit } }),
      signal,
    });

    if (res.ok) {
      const json = await res.json();
      const mediaList = json?.data?.Page?.media || [];
      return mediaList
        .filter((m: any) => !isDeviantOrAdultAnime(m.genres, m.title?.english || m.title?.romaji, m.description))
        .map((m: any) => ({
          id: m.id,
          idMal: m.idMal,
          titleRomaji: m.title?.romaji || m.title?.english || '',
          titleEn: m.title?.english || m.title?.romaji || '',
          episodes: m.episodes,
          coverImage: m.coverImage?.extraLarge || m.coverImage?.large,
          synopsis: (m.description || '').replace(/<[^>]*>/g, '').trim(),
          averageScore: m.averageScore,
          genres: m.genres || [],
        }));
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
  }

  // Fallback to Kitsu
  try {
    const kitsuResults = await searchKitsuAnime(q, signal);
    return kitsuResults.map(k => ({
      id: k.id,
      titleRomaji: k.name,
      titleEn: k.nameEn || k.name,
      episodes: k.episodes,
      coverImage: k.posterUrl,
      synopsis: k.synopsis,
      averageScore: k.averageRating ? k.averageRating * 10 : null,
      genres: [],
    }));
  } catch {
    return [];
  }
}

const GENRE_ID_BATCH_SIZE = 50;
const GENRE_POLITE_DELAY_MS = 250;
const GENRE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const GENRE_CACHE_MAX_ENTRIES = 1000;
const GENRE_CACHE_KEY = 'anime_dashboard_anilist_genres_v1';

export interface GenreFetchMetadata {
  anilistId: number | null;
  genres: string[];
  tags: AniListTag[];
  isAdult: boolean;
  isBlocked: boolean;
  seasonYear: number | null;
  description: string | null;
  matchedTitle: string | null;
}

const genreMetadataCache = new Map<string, { value: GenreFetchMetadata; expiresAt: number }>();
let genreCacheLoaded = false;

function loadGenreCacheOnce(): void {
  if (genreCacheLoaded) return;
  genreCacheLoaded = true;
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(GENRE_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    const now = Date.now();
    for (const [k, v] of Object.entries<any>(parsed)) {
      if (v && typeof v.expiresAt === 'number' && v.expiresAt > now && v.value && Array.isArray(v.value.genres)) {
        genreMetadataCache.set(k, { value: v.value as GenreFetchMetadata, expiresAt: v.expiresAt });
      }
    }
  } catch {
    // ignore storage errors
  }
}

function saveGenreCache(): void {
  try {
    const now = Date.now();
    for (const [k, v] of genreMetadataCache.entries()) {
      if (v.expiresAt <= now) genreMetadataCache.delete(k);
    }
    if (genreMetadataCache.size > GENRE_CACHE_MAX_ENTRIES) {
      const overflow = genreMetadataCache.size - GENRE_CACHE_MAX_ENTRIES;
      let removed = 0;
      for (const k of genreMetadataCache.keys()) {
        genreMetadataCache.delete(k);
        removed++;
        if (removed >= overflow) break;
      }
    }
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(GENRE_CACHE_KEY, JSON.stringify(Object.fromEntries(genreMetadataCache.entries())));
  } catch {
    // ignore storage errors
  }
}

export function clearAniListGenreCache(): void {
  genreMetadataCache.clear();
  genreCacheLoaded = false;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(GENRE_CACHE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function genreCacheKeyForTarget(t: SeasonCheckTarget): string | null {
  if (t.anilistId && Number(t.anilistId) > 0) return `id:${Math.trunc(Number(t.anilistId))}`;
  if (t.malId && Number(t.malId) > 0) return `mal:${Math.trunc(Number(t.malId))}`;
  const cleanTitle = (t.title || '').trim().toLowerCase();
  return cleanTitle ? `title:${cleanTitle}` : null;
}

function normalizeAniListTags(raw: unknown): AniListTag[] {
  if (!Array.isArray(raw)) return [];
  const out: AniListTag[] = [];
  for (const t of raw) {
    if (typeof t === 'string') {
      const name = t.trim();
      if (name) out.push({ name, rank: null, category: null });
    } else if (t && typeof t === 'object' && typeof (t as any).name === 'string') {
      const name = (t as any).name.trim();
      if (!name) continue;
      out.push({
        name,
        rank: typeof (t as any).rank === 'number' && Number.isFinite((t as any).rank) ? (t as any).rank : null,
        category: typeof (t as any).category === 'string' ? (t as any).category : null,
      });
    }
  }
  return out;
}

function toGenreFetchMetadata(media: any): GenreFetchMetadata {
  const genres = Array.isArray(media?.genres)
    ? media.genres.filter((g: unknown): g is string => typeof g === 'string' && g.trim().length > 0)
    : [];
  const tags = normalizeAniListTags(media?.tags);
  const isAdult = media?.isAdult === true;
  const isBlocked = isBlockedAdultContent({
    anilistId: Number.isFinite(Number(media?.id)) ? Number(media.id) : null,
    isAdult,
    genres,
    tags,
    title: media?.title?.english || media?.title?.romaji,
  });
  return {
    anilistId: Number.isFinite(Number(media?.id)) ? Number(media.id) : null,
    genres,
    tags,
    isAdult,
    isBlocked,
    seasonYear:
      Number(media?.seasonYear) > 0
        ? Number(media.seasonYear)
        : Number(media?.startDate?.year) > 0
          ? Number(media.startDate.year)
          : null,
    description: null,
    matchedTitle: media?.title?.english || media?.title?.romaji || null,
  };
}

/**
 * جلب تصنيفات (genres) ووسوم (tags) وبيانات isAdult من AniList بدفعات كبيرة
 * (حتى 50 معرّفاً في الطلب الواحد مع كاش محلي 24 ساعة).
 */
export async function fetchAniListGenresForItems(
  targets: SeasonCheckTarget[],
  opts: {
    client?: AniListClient;
    signal?: AbortSignal;
    contentFilterOverrides?: ContentFilterOverrides | null;
    onProgress?: (done: number, total: number) => void;
  } = {}
): Promise<Map<number, GenreFetchMetadata>> {
  const out = new Map<number, GenreFetchMetadata>();
  if (!targets.length) return out;

  const activeOverrides = opts.contentFilterOverrides ?? null;
  const withOverrideBlock = (meta: GenreFetchMetadata): GenreFetchMetadata => ({
    ...meta,
    isBlocked: isBlockedAdultContent(
      {
        anilistId: meta.anilistId,
        isAdult: meta.isAdult,
        genres: meta.genres,
        tags: meta.tags,
        title: meta.matchedTitle,
        description: meta.description,
      },
      activeOverrides
    ),
  });

  loadGenreCacheOnce();
  const client = opts.client || new AniListClient(undefined, GENRE_POLITE_DELAY_MS);
  const total = targets.length;
  let done = 0;
  let cacheDirty = false;
  const now = Date.now();

  const idTargets: SeasonCheckTarget[] = [];
  const malTargets: SeasonCheckTarget[] = [];
  const searchTargets: SeasonCheckTarget[] = [];

  for (const t of targets) {
    const cacheKey = genreCacheKeyForTarget(t);
    const cached = cacheKey ? genreMetadataCache.get(cacheKey) : undefined;
    if (cached && cached.expiresAt > now) {
      out.set(t.key, withOverrideBlock(cached.value));
      done++;
      continue;
    }
    if (t.anilistId && Number(t.anilistId) > 0) idTargets.push(t);
    else if (t.malId && Number(t.malId) > 0) malTargets.push(t);
    else searchTargets.push(t);
  }

  if (done > 0) {
    opts.onProgress?.(Math.min(done, total), total);
  }

  const LIGHT_GENRE_FIELDS =
    'id idMal isAdult genres tags { name rank category } seasonYear startDate { year } title { romaji english }';

  const uniqueIdGroups = new Map<number, SeasonCheckTarget[]>();
  for (const t of idTargets) {
    const aid = Math.trunc(Number(t.anilistId));
    const list = uniqueIdGroups.get(aid) || [];
    list.push(t);
    uniqueIdGroups.set(aid, list);
  }
  const uniqueIds = Array.from(uniqueIdGroups.keys());
  const ID_QUERY = `query ($ids: [Int]) {
    Page(page: 1, perPage: 50) {
      media(id_in: $ids, type: ANIME) {
        ${LIGHT_GENRE_FIELDS}
      }
    }
  }`;

  for (let i = 0; i < uniqueIds.length; i += GENRE_ID_BATCH_SIZE) {
    if (opts.signal?.aborted) break;
    const chunkIds = uniqueIds.slice(i, i + GENRE_ID_BATCH_SIZE);
    const batchTargets = chunkIds.flatMap(id => uniqueIdGroups.get(id) || []);
    try {
      const data = await client.query<Record<string, any>>(ID_QUERY, opts.signal, { ids: chunkIds });
      const list: any[] = Array.isArray(data?.Page?.media) ? data.Page.media : [];
      const byId = new Map<number, any>();
      for (const media of list) {
        if (media && Number.isFinite(Number(media.id))) {
          byId.set(Math.trunc(Number(media.id)), media);
        }
      }
      for (const id of chunkIds) {
        const media = byId.get(id);
        if (!media) continue;
        const meta = toGenreFetchMetadata(media);
        genreMetadataCache.set(`id:${id}`, { value: meta, expiresAt: Date.now() + GENRE_CACHE_TTL_MS });
        cacheDirty = true;
        const effective = withOverrideBlock(meta);
        for (const t of uniqueIdGroups.get(id) || []) {
          out.set(t.key, effective);
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') break;
    }
    done += batchTargets.length;
    opts.onProgress?.(Math.min(done, total), total);
  }

  const uniqueMalGroups = new Map<number, SeasonCheckTarget[]>();
  for (const t of malTargets) {
    const mid = Math.trunc(Number(t.malId));
    const list = uniqueMalGroups.get(mid) || [];
    list.push(t);
    uniqueMalGroups.set(mid, list);
  }
  const uniqueMalIds = Array.from(uniqueMalGroups.keys());
  const MAL_QUERY = `query ($malIds: [Int]) {
    Page(page: 1, perPage: 50) {
      media(idMal_in: $malIds, type: ANIME) {
        ${LIGHT_GENRE_FIELDS}
      }
    }
  }`;

  for (let i = 0; i < uniqueMalIds.length; i += GENRE_ID_BATCH_SIZE) {
    if (opts.signal?.aborted) break;
    const chunkMalIds = uniqueMalIds.slice(i, i + GENRE_ID_BATCH_SIZE);
    const batchTargets = chunkMalIds.flatMap(id => uniqueMalGroups.get(id) || []);
    try {
      const data = await client.query<Record<string, any>>(MAL_QUERY, opts.signal, { malIds: chunkMalIds });
      const list: any[] = Array.isArray(data?.Page?.media) ? data.Page.media : [];
      const byMalId = new Map<number, any>();
      for (const media of list) {
        if (media && Number.isFinite(Number(media.idMal))) {
          byMalId.set(Math.trunc(Number(media.idMal)), media);
        }
      }
      for (const mid of chunkMalIds) {
        const media = byMalId.get(mid);
        if (!media) continue;
        const meta = toGenreFetchMetadata(media);
        genreMetadataCache.set(`mal:${mid}`, { value: meta, expiresAt: Date.now() + GENRE_CACHE_TTL_MS });
        if (meta.anilistId) {
          genreMetadataCache.set(`id:${meta.anilistId}`, { value: meta, expiresAt: Date.now() + GENRE_CACHE_TTL_MS });
        }
        cacheDirty = true;
        const effective = withOverrideBlock(meta);
        for (const t of uniqueMalGroups.get(mid) || []) {
          out.set(t.key, effective);
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') break;
    }
    done += batchTargets.length;
    opts.onProgress?.(Math.min(done, total), total);
  }

  const SEARCH_GENRE_FIELDS =
    'id idMal isAdult genres tags { name rank category } seasonYear startDate { year } title { romaji english native } popularity synonyms';

  for (let i = 0; i < searchTargets.length; i += SEARCH_BATCH_SIZE) {
    if (opts.signal?.aborted) break;
    const batch = searchTargets.slice(i, i + SEARCH_BATCH_SIZE);
    const parts = batch.map(
      (t, idx) =>
        `g${idx}: Page(perPage:3){ media(search:${JSON.stringify(t.title)}, type:ANIME, sort:SEARCH_MATCH){ ${SEARCH_GENRE_FIELDS} } }`
    );

    try {
      const data = await client.query<Record<string, any>>(`query { ${parts.join(' ')} }`, opts.signal);
      batch.forEach((t, idx) => {
        const entry = data?.[`g${idx}`];
        if (!entry) return;
        const media = Array.isArray(entry.media) ? pickBestMatch(t.title, entry.media) : entry;
        if (!media) return;
        const meta = toGenreFetchMetadata(media);
        const key = genreCacheKeyForTarget(t);
        if (key) {
          genreMetadataCache.set(key, { value: meta, expiresAt: Date.now() + GENRE_CACHE_TTL_MS });
        }
        if (meta.anilistId) {
          genreMetadataCache.set(`id:${meta.anilistId}`, { value: meta, expiresAt: Date.now() + GENRE_CACHE_TTL_MS });
        }
        cacheDirty = true;
        out.set(t.key, withOverrideBlock(meta));
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') break;
    }
    done += batch.length;
    opts.onProgress?.(Math.min(done, total), total);
  }

  if (cacheDirty) saveGenreCache();
  return out;
}

