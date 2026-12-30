/**
 * عميل ومحرّك مطابقة مزامنة Stremio (يحتسب أي حلقة تم فتحها أو تشغيلها أو تعليمها بـ صح ✓).
 * قاعدة صارمة: لا يُنقص أي حلقة ولا يمس الأعمال غير المشغّلة في Stremio.
 */
import { AnimeCategory, AnimeItem, AnimeStatus, CategorySystem, StremioIgnoredStore } from '../types';
import { applyProgress, normalizeSearchText } from '../lib/animeList';
import { inferCategoryFromGenres } from '../lib/categories';
import { isBlockedAdultContent, type ContentFilterOverrides } from '../lib/contentFilter';

export type { StremioIgnoredStore };

export interface StremioWatchedItem {
  id: string;
  name: string;
  type: string;
  poster: string | null;
  watchedCount: number;
  lastWatched: string | null;
  lastVideoId: string | null;
}

export interface StremioSyncProposal {
  animeId: number;
  animeName: string;
  animeNameEn: string;
  poster: string | null;
  stremioId: string;
  stremioName: string;
  currentWatched: number;
  proposedWatched: number;
  deltaEpisodes: number;
  totalEpisodes: number;
  currentStatus: AnimeStatus;
  proposedStatus: AnimeStatus;
  lastWatched: string | null;
  targetSeasonAnilistId?: number | null;
  targetSeasonWatched?: number;
  isExcludedPartUpdate?: boolean;
}

export interface StremioNewAnimeProposal {
  stremioId: string;
  stremioName: string;
  anilistId: number;
  malId: number | null;
  nameEn: string;
  nameRomaji: string;
  watchedEpisodes: number;
  totalEpisodes: number;
  episodeMinutes: number | null;
  format: string | null;
  rating: number | null;
  genres: string[];
  synopsis: string;
  imageUrl: string | null;
  proposedStatus: AnimeStatus;
  proposedCategory: AnimeCategory;
  lastWatched: string | null;
}

export interface StremioSyncDiff {
  proposals: StremioSyncProposal[];
  newAnimeProposals: StremioNewAnimeProposal[];
  unchangedMatchedCount: number;
  unmatchedWatched: StremioWatchedItem[];
}

export function finalizeProposalWithSimulation(
  anime: AnimeItem,
  proposal: StremioSyncProposal
): StremioSyncProposal | null {
  const simulated = applyProgress(anime, proposal.proposedWatched);
  const progressState = (item: AnimeItem) =>
    JSON.stringify({
      watchedEps: item.watchedEps,
      status: item.status,
      seasonProgress: item.seasonProgress?.map(part => [
        part.key,
        part.includeInSeriesTotal,
        part.watchedEpisodes,
      ]),
    });

  if (progressState(anime) === progressState(simulated)) return null;
  return {
    ...proposal,
    proposedWatched: simulated.watchedEps,
    deltaEpisodes: Math.max(0, simulated.watchedEps - anime.watchedEps),
    proposedStatus: simulated.status,
  };
}

export async function stremioLogin(email: string, password: string): Promise<{ authKey: string; email: string }> {
  // 1. اتصال مباشر من متصفح المستخدم إلى Stremio بصيغة text/plain (طلب CORS بسيط بدون preflight)
  try {
    const directRes = await fetch('https://api.strem.io/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        type: 'Auth',
        email: email.trim(),
        password,
        facebook: false,
      }),
    });
    const directData = await directRes.json().catch(() => null);
    if (directData?.error) {
      throw new Error(directData.error.message || 'البريد الإلكتروني أو كلمة المرور غير صحيحة في Stremio.');
    }
    const authKey = typeof directData?.result?.authKey === 'string' ? directData.result.authKey.trim() : '';
    if (directRes.ok && authKey) {
      return {
        authKey,
        email: directData?.result?.user?.email || email.trim(),
      };
    }
  } catch (err: any) {
    if (err?.message && !/failed to fetch|networkerror|load failed/i.test(err.message)) {
      throw err;
    }
  }

  // 2. احتياطي عبر الخادم
  const res = await fetch('/api/stremio/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'تعذر تسجيل الدخول إلى Stremio.');
  }
  return { authKey: data.authKey, email: data.email || email.trim() };
}

export async function fetchStremioWatched(authKey: string): Promise<{ items: StremioWatchedItem[]; syncedAt: string }> {
  // 1. جلب المكتبة مباشرة من متصفح المستخدم بصيغة text/plain (بدون preflight) ثم فك bitfield الحلقات على الخادم
  try {
    const directRes = await fetch('https://api.strem.io/api/datastoreGet', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        type: 'DatastoreGet',
        authKey: authKey.trim(),
        collection: 'libraryItem',
        ids: [],
        all: true,
      }),
    });
    const directData = await directRes.json().catch(() => null);
    if (directData?.error) {
      throw new Error(directData.error.message || 'انتهت جلسة Stremio أو مفتاح الجلسة غير صالح.');
    }
    if (directRes.ok && Array.isArray(directData?.result)) {
      const parseRes = await fetch('/api/stremio/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawLibrary: directData.result }),
      });
      const parsed = await parseRes.json().catch(() => ({}));
      if (parseRes.ok) {
        return {
          items: Array.isArray(parsed?.items) ? parsed.items : [],
          syncedAt: typeof parsed?.syncedAt === 'string' ? parsed.syncedAt : new Date().toISOString(),
        };
      }
    }
  } catch (err: any) {
    if (err?.message && !/failed to fetch|networkerror|load failed/i.test(err.message)) {
      throw err;
    }
  }

  // 2. احتياطي عبر الخادم
  const res = await fetch('/api/stremio/library', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ authKey: authKey.trim() }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'تعذر جلب مكتبة Stremio.');
  }
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    syncedAt: typeof data?.syncedAt === 'string' ? data.syncedAt : new Date().toISOString(),
  };
}

function matchAnimeForStremioItem(stremio: StremioWatchedItem, animeList: AnimeItem[]): AnimeItem | null {
  const rawId = (stremio.id || '').toLowerCase();
  const malMatch = rawId.match(/^mal:(\d+)$/);
  if (malMatch) {
    const malId = Number(malMatch[1]);
    const found = animeList.find(a => a.category !== 'secret' && a.malId === malId);
    if (found) return found;
  }
  const anilistMatch = rawId.match(/^anilist:(\d+)$/);
  if (anilistMatch) {
    const anilistId = Number(anilistMatch[1]);
    const found = animeList.find(a => a.category !== 'secret' && a.anilistId === anilistId);
    if (found) return found;
  }

  const target = normalizeSearchText(stremio.name);
  if (!target || target.length < 2) return null;

  // 1. Exact normalized title match
  for (const anime of animeList) {
    if (anime.category === 'secret') continue;
    const en = normalizeSearchText(anime.nameEn);
    const ar = normalizeSearchText(anime.name);
    if ((en && en === target) || (ar && ar === target)) {
      return anime;
    }
  }

  // 2. High-confidence containment match (avoid very short false positives)
  if (target.length >= 5) {
    let best: AnimeItem | null = null;
    let bestDiff = Infinity;
    for (const anime of animeList) {
      if (anime.category === 'secret') continue;
      const candidates = [normalizeSearchText(anime.nameEn), normalizeSearchText(anime.name)].filter(
        c => c.length >= 5
      );
      for (const cand of candidates) {
        if (cand.includes(target) || target.includes(cand)) {
          const diff = Math.abs(cand.length - target.length);
          const ratio = Math.min(cand.length, target.length) / Math.max(cand.length, target.length);
          if (ratio >= 0.65 && diff < bestDiff) {
            best = anime;
            bestDiff = diff;
          }
        }
      }
    }
    if (best) return best;
  }

  return null;
}

/**
 * مقارنة مكتبة Stremio (المعلّم عليها بـ صح فقط) مع سجل المستخدم.
 * لا يقترح أي تعديل إلا إذا زاد عدد الحلقات المشاهدة في Stremio عن السجل الحالي.
 */
export function buildStremioSyncDiff(
  stremioItems: StremioWatchedItem[],
  animeList: AnimeItem[]
): StremioSyncDiff {
  const proposalsByAnimeId = new Map<number, StremioSyncProposal>();
  const matchedAnimeIds = new Set<number>();
  const unmatchedWatched: StremioWatchedItem[] = [];

  for (const item of stremioItems) {
    if (!item || item.watchedCount <= 0) continue;
    const matched = matchAnimeForStremioItem(item, animeList);
    if (!matched) {
      unmatchedWatched.push(item);
      continue;
    }

    matchedAnimeIds.add(matched.id);
    const mediaFormat = (matched.mediaFormat || '').toUpperCase();
    if (
      ['MOVIE', 'OVA'].includes(mediaFormat) ||
      (item.type === 'movie' && matched.episodes > 1)
    ) {
      continue;
    }
    const currentWatched = Math.max(0, Number(matched.watchedEps) || 0);
    const totalEpisodes = Math.max(0, Number(matched.episodes) || 0);
    const cappedWatched =
      totalEpisodes > 0 ? Math.min(totalEpisodes, item.watchedCount) : item.watchedCount;

    if (cappedWatched <= currentWatched) continue;

    const proposedStatus: AnimeStatus =
      totalEpisodes > 0 && cappedWatched >= totalEpisodes ? 'done' : 'watching';

    const finalized = finalizeProposalWithSimulation(matched, {
      animeId: matched.id,
      animeName: matched.name,
      animeNameEn: matched.nameEn || matched.name,
      poster: matched.imageUrl || item.poster || null,
      stremioId: item.id,
      stremioName: item.name,
      currentWatched,
      proposedWatched: cappedWatched,
      deltaEpisodes: cappedWatched - currentWatched,
      totalEpisodes,
      currentStatus: matched.status,
      proposedStatus,
      lastWatched: item.lastWatched,
    });
    if (!finalized) continue;
    const existing = proposalsByAnimeId.get(matched.id);
    if (existing && existing.proposedWatched >= finalized.proposedWatched) continue;
    proposalsByAnimeId.set(matched.id, finalized);
  }

  const proposals = Array.from(proposalsByAnimeId.values()).sort(
    (a, b) => b.deltaEpisodes - a.deltaEpisodes
  );
  const unchangedMatchedCount = Array.from(matchedAnimeIds).filter(
    animeId => !proposalsByAnimeId.has(animeId)
  ).length;

  return {
    proposals,
    newAnimeProposals: [],
    unchangedMatchedCount,
    unmatchedWatched,
  };
}

/**
 * يستعلم من الخادم عن العناصر غير الموجودة في السجل، ويعيد الأنميات المؤكدة عبر AniList فقط
 * مع استبعاد الأعمال الإباحية/المحظورة وتعيين التصنيف المناسب للنظام النشط ومنع التكرار.
 */
export async function resolveNewAnimeFromStremio(
  unmatchedWatched: StremioWatchedItem[],
  animeList: AnimeItem[],
  opts: {
    categorySystem?: CategorySystem;
    contentFilterOverrides?: ContentFilterOverrides | null;
  } = {}
): Promise<StremioNewAnimeProposal[]> {
  if (!unmatchedWatched.length) return [];
  try {
    const res = await fetch('/api/stremio/resolve-anime', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: unmatchedWatched }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const rawList: any[] = Array.isArray(data?.animeItems) ? data.animeItems : [];

    const existingAnilist = new Set(animeList.map(a => a.anilistId).filter(Boolean));
    const existingMal = new Set(animeList.map(a => a.malId).filter(Boolean));
    const existingNames = new Set(
      animeList
        .flatMap(a => [normalizeSearchText(a.nameEn), normalizeSearchText(a.name)])
        .filter(Boolean)
    );

    const results: StremioNewAnimeProposal[] = [];
    for (const item of rawList) {
      if (!item || !item.anilistId) continue;
      const genres: string[] = Array.isArray(item.genres) ? item.genres : [];
      if (
        isBlockedAdultContent(
          {
            anilistId: Number(item.anilistId),
            genres,
            tags: item.tags ?? null,
            isAdult: item.isAdult === true,
            title: item.nameEn || item.nameRomaji || item.stremioName,
            description: item.synopsis,
          },
          opts.contentFilterOverrides
        )
      ) {
        continue;
      }
      if (existingAnilist.has(item.anilistId)) continue;
      if (item.malId && existingMal.has(item.malId)) continue;
      const normEn = normalizeSearchText(item.nameEn);
      const normRomaji = normalizeSearchText(item.nameRomaji);
      if ((normEn && existingNames.has(normEn)) || (normRomaji && existingNames.has(normRomaji))) {
        continue;
      }

      const totalEpisodes = Math.max(0, Number(item.episodes) || 0);
      const rawWatched = Math.max(1, Number(item.watchedCount) || 1);
      const watchedEpisodes = totalEpisodes > 0 ? Math.min(totalEpisodes, rawWatched) : rawWatched;
      const proposedStatus: AnimeStatus =
        totalEpisodes > 0 && watchedEpisodes >= totalEpisodes ? 'done' : 'watching';

      results.push({
        stremioId: item.stremioId,
        stremioName: item.stremioName,
        anilistId: Number(item.anilistId),
        malId: item.malId ? Number(item.malId) : null,
        nameEn: item.nameEn || item.nameRomaji || item.stremioName,
        nameRomaji: item.nameRomaji || item.nameEn || item.stremioName,
        watchedEpisodes,
        totalEpisodes,
        episodeMinutes: item.episodeMinutes ?? null,
        format: item.format ?? null,
        rating: item.rating ?? null,
        genres,
        synopsis: item.synopsis || 'تمت الإضافة من مزامنة Stremio (مُتحقق عبر AniList).',
        imageUrl: item.imageUrl ?? null,
        proposedStatus,
        proposedCategory: inferCategoryFromGenres(genres, {
          title: `${item.nameEn || ''} ${item.nameRomaji || ''}`,
          synopsis: item.synopsis,
          tags: item.tags ?? null,
          fallback: 'misc',
          categorySystem: opts.categorySystem,
        }),
        lastWatched: item.lastWatched ?? null,
      });
    }
    return results;
  } catch {
    return [];
  }
}

/** بصمة مختصرة لحزمة التعديلات المقترحة حتى لا يُسأل المستخدم مرتين عن نفس التعديلات */
export function buildStremioDiffFingerprint(diff: StremioSyncDiff): string {
  const upd = diff.proposals
    .map(p => `u:${p.animeId}:${p.proposedWatched}`)
    .sort()
    .join(',');
  const add = diff.newAnimeProposals
    .map(n => `a:${n.anilistId}:${n.watchedEpisodes}`)
    .sort()
    .join(',');
  return `${upd}|${add}`;
}

export const STREMIO_IGNORED_STORAGE = 'stremio_ignored_items_v1';

export function loadStremioIgnored(): StremioIgnoredStore {
  try {
    const raw = localStorage.getItem(STREMIO_IGNORED_STORAGE);
    if (!raw) return { newAnilistIds: [], newStremioIds: [], updatesByAnimeId: {} };
    const parsed = JSON.parse(raw);
    return {
      newAnilistIds: Array.isArray(parsed?.newAnilistIds) ? parsed.newAnilistIds.map(Number).filter(Boolean) : [],
      newStremioIds: Array.isArray(parsed?.newStremioIds) ? parsed.newStremioIds.map(String).filter(Boolean) : [],
      updatesByAnimeId:
        parsed?.updatesByAnimeId && typeof parsed.updatesByAnimeId === 'object'
          ? parsed.updatesByAnimeId
          : {},
    };
  } catch {
    return { newAnilistIds: [], newStremioIds: [], updatesByAnimeId: {} };
  }
}

export function saveStremioIgnored(store: StremioIgnoredStore): void {
  try {
    localStorage.setItem(STREMIO_IGNORED_STORAGE, JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
}

function getExcludedPartIgnorePrefix(p: Pick<StremioSyncProposal, 'animeId' | 'targetSeasonAnilistId' | 'stremioId'>): string {
  return `part:${p.animeId}:${p.targetSeasonAnilistId ?? p.stremioId}:`;
}

function getIgnoredExcludedPartWatched(newStremioIds: string[], prefix: string): number {
  let maxVal = 0;
  for (const entry of newStremioIds) {
    if (!entry.startsWith(prefix)) continue;
    const raw = entry.slice(prefix.length);
    const n = Math.trunc(Number(raw));
    if (Number.isFinite(n) && n > maxVal) maxVal = n;
  }
  return maxVal;
}

export function mergeIgnoredStremioStore(
  current: StremioIgnoredStore,
  updates: StremioSyncProposal[],
  newAnimes: StremioNewAnimeProposal[]
): StremioIgnoredStore {
  const anilistSet = new Set(current.newAnilistIds);
  const stremioSet = new Set(current.newStremioIds);
  const updatesMap = { ...current.updatesByAnimeId };

  for (const u of updates) {
    if (u.isExcludedPartUpdate) {
      const prefix = getExcludedPartIgnorePrefix(u);
      const prevPart = getIgnoredExcludedPartWatched(Array.from(stremioSet), prefix);
      const val = Math.max(prevPart, Math.max(1, Math.trunc(Number(u.targetSeasonWatched) || 1)));
      for (const existing of Array.from(stremioSet)) {
        if (existing.startsWith(prefix)) stremioSet.delete(existing);
      }
      stremioSet.add(`${prefix}${val}`);
      continue;
    }
    const prev = Number(updatesMap[String(u.animeId)] || 0);
    if (u.proposedWatched > prev) {
      updatesMap[String(u.animeId)] = u.proposedWatched;
    }
  }
  for (const n of newAnimes) {
    if (n.anilistId) anilistSet.add(n.anilistId);
    if (n.stremioId) stremioSet.add(n.stremioId);
  }

  return {
    newAnilistIds: Array.from(anilistSet),
    newStremioIds: Array.from(stremioSet),
    updatesByAnimeId: updatesMap,
  };
}

export function ignoreStremioProposals(
  updates: StremioSyncProposal[],
  newAnimes: StremioNewAnimeProposal[]
): StremioIgnoredStore {
  const next = mergeIgnoredStremioStore(loadStremioIgnored(), updates, newAnimes);
  saveStremioIgnored(next);
  return next;
}

export function clearStremioIgnored(): void {
  try {
    localStorage.removeItem(STREMIO_IGNORED_STORAGE);
  } catch {
    // ignore
  }
}

/** تصفية أي اقتراح سبق أن طلب المستخدم عدم اقتراحه مرة ثانية */
export function filterIgnoredStremioDiff(
  diff: StremioSyncDiff,
  ignored: StremioIgnoredStore = loadStremioIgnored()
): StremioSyncDiff {
  const anilistSet = new Set(ignored.newAnilistIds);
  const stremioSet = new Set(ignored.newStremioIds);

  const proposals = diff.proposals.filter(p => {
    if (p.isExcludedPartUpdate) {
      const prefix = getExcludedPartIgnorePrefix(p);
      const ignoredPartUpTo = getIgnoredExcludedPartWatched(ignored.newStremioIds, prefix);
      return (p.targetSeasonWatched ?? 1) > ignoredPartUpTo;
    }
    const ignoredUpTo = Number(ignored.updatesByAnimeId[String(p.animeId)] || 0);
    return p.proposedWatched > ignoredUpTo;
  });

  const newAnimeProposals = diff.newAnimeProposals.filter(
    n => !anilistSet.has(n.anilistId) && !stremioSet.has(n.stremioId)
  );

  return {
    ...diff,
    proposals,
    newAnimeProposals,
  };
}

/** يستبعد أي اقتراح سبق تطبيقه في السجل الحالي أو تجاهله من السحابة/المحلي */
export function pruneStremioDiffAgainstLedger(
  diff: StremioSyncDiff,
  animeList: AnimeItem[],
  ignored: StremioIgnoredStore = loadStremioIgnored()
): StremioSyncDiff {
  const nonSecret = animeList.filter(a => a.category !== 'secret');
  const byId = new Map(nonSecret.map(a => [a.id, a]));
  const existingAnilistIds = new Set<number>();
  for (const a of nonSecret) {
    if (a.anilistId != null && Number.isFinite(a.anilistId)) existingAnilistIds.add(a.anilistId);
    for (const sp of a.seasonProgress || []) {
      if (sp.anilistId != null && Number.isFinite(sp.anilistId)) existingAnilistIds.add(sp.anilistId);
    }
  }
  const existingMalIds = new Set(
    nonSecret.map(a => a.malId).filter((v): v is number => v != null && Number.isFinite(v))
  );
  const existingTitles = new Set<string>();
  for (const a of nonSecret) {
    for (const t of [a.nameEn, a.name]) {
      const n = normalizeSearchText(t);
      if (n) existingTitles.add(n);
    }
  }

  const proposals = diff.proposals
    .map(p => {
      const matched = byId.get(p.animeId);
      if (!matched) return null;
      return finalizeProposalWithSimulation(matched, p);
    })
    .filter((p): p is StremioSyncProposal => Boolean(p));

  const newAnimeProposals = diff.newAnimeProposals.filter(n => {
    if (n.anilistId && existingAnilistIds.has(n.anilistId)) return false;
    if (n.malId != null && existingMalIds.has(n.malId)) return false;
    const names = [n.nameEn, n.nameRomaji, n.stremioName]
      .map(normalizeSearchText)
      .filter(Boolean);
    if (names.some(name => existingTitles.has(name))) return false;
    return true;
  });

  return filterIgnoredStremioDiff(
    {
      ...diff,
      proposals,
      newAnimeProposals,
    },
    ignored
  );
}
