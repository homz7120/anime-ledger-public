/**
 * عميل AniList GraphQL لفحص المواسم الجديدة.
 * - يجمع عدة أعمال في طلب واحد (aliases) لتقليل عدد الطلبات.
 * - يحترم حد الطلبات (حالياً ~30 طلب/دقيقة) ويعيد المحاولة عند 429.
 */
import { AnimeSeasonProgress } from '../types';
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

  async query<T = any>(query: string, signal?: AbortSignal): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      await this.throttle();
      const res = await this.fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query }),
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
  const badGenres = new Set(['ecchi', 'hentai', 'erotica']);
  if (genres && genres.some(g => badGenres.has((g || '').toLowerCase().trim()))) {
    return true;
  }
  const text = `${title || ''} ${description || ''}`.toLowerCase();
  if (/\br-?18\b/i.test(text) || /\bhentai\b/i.test(text) || /\berotica\b/i.test(text)) {
    return true;
  }
  return false;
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
          sort: [POPULARITY_DESC],
          isAdult: false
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
        media(type: ANIME, search: $search, isAdult: false, sort: [POPULARITY_DESC]) {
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

