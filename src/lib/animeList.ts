/**
 * عمليات نقية على قائمة الأنمي (بدون React وبدون تخزين) — قابلة للاختبار.
 */
import {
  AnimeCategory,
  AnimeItem,
  AnimeSeason,
  AnimeSeasonProgress,
  AnimeStatus,
  NextReleaseInfo,
} from '../types';
import {
  SeasonInfo,
  describeSeasonInfo,
  formatArabicDate,
  FORMAT_LABELS,
} from './seasons';
import {
  findKnownSeasonBreakdown,
  findKnownSeasonNumberForTitle,
  buildKnownAnimeSeasons,
  KnownSeasonDef,
} from '../data/knownSeasonBreakdowns';

const lower = (s: string | null | undefined) => (s || '').toLowerCase().trim();

/** تطبيع البحث: يتجاهل التشكيل والرموز، ويوحّد صور الألف والياء لتقليل أخطاء البحث العربي والإنجليزي. */
export function normalizeSearchText(value: string | null | undefined): string {
  return (value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .toLocaleLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/×/g, ' x ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export const titleKey = (a: { name?: string; nameEn?: string }) => lower(a.nameEn) || lower(a.name);

/* ─────────────────────────────────────────────────────────────
   Multi-season helpers & Smart Auto-Correction Logic
   ───────────────────────────────────────────────────────────── */

/** حساب إجمالي حلقات العمل بدقة (مجموع حلقات المواسم إذا وجدت، أو episodes الأساسي) */
export function getTotalEpisodes(anime: Pick<AnimeItem, 'episodes' | 'seasons'>): number {
  if (anime.seasons && anime.seasons.length > 0) {
    return anime.seasons.reduce((acc, s) => acc + (s.episodes || 0), 0);
  }
  return anime.episodes || 0;
}

/** حساب إجمالي الحلقات المشاهدة للعمل بدقة */
export function getTotalWatched(anime: Pick<AnimeItem, 'watchedEps' | 'seasons'>): number {
  if (anime.seasons && anime.seasons.length > 0) {
    return anime.seasons.reduce((acc, s) => acc + (s.watchedEps || 0), 0);
  }
  return anime.watchedEps || 0;
}

/** تحديد الموسم النشط الذي يشاهده المستخدم حالياً */
export function getActiveSeason(anime: AnimeItem): AnimeSeason | null {
  if (!anime.seasons || anime.seasons.length === 0) return null;
  const current = anime.seasons.find(s => (s.watchedEps || 0) < (s.episodes || 0));
  return current || anime.seasons[anime.seasons.length - 1];
}

/** فحص هل عنوان الموسم عام مثل "الموسم 1" أو "Season 2" بدون عنوان فرعي */
export function isGenericSeasonTitle(title: string | null | undefined): boolean {
  if (!title) return true;
  const t = title.trim();
  if (/^(الموسم|الجزء|موسم|جزء)\s*(\d+|[١٢٣٤٥٦٧٨٩]+|الأول|الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الأخير)?$/i.test(t)) {
    return true;
  }
  if (/^(season|part|s)\s*(\d+|[ivx]+)?$/i.test(t)) {
    return true;
  }
  return false;
}

/** استخراج رقم الموسم (1-based) من عنوان الموسم بمطابقة القواميس والتعابير النمطية */
export function extractSeasonNumber(
  title: string | null | undefined,
  knownDefs?: KnownSeasonDef[] | null
): number | null {
  if (!title) return null;
  const fromKnown = findKnownSeasonNumberForTitle(title, knownDefs);
  if (fromKnown !== null) return fromKnown;

  const t = title.trim();

  // عربي: الموسم 2 / الجزء 3
  const arNumMatch = t.match(/(?:الموسم|الجزء|موسم|جزء)\s*(\d+|[١٢٣٤٥٦٧٨٩]+)/i);
  if (arNumMatch) {
    const numStr = arNumMatch[1].replace(/[١٢٣٤٥٦٧٨٩]/g, d => String('١٢٣٤٥٦٧٨٩'.indexOf(d) + 1));
    return parseInt(numStr, 10);
  }

  // إنجليزي: Season 2 / S2 / Part 2 / 2nd Season
  const enMatch = t.match(/\b(?:season|s|part)\s*(\d+)\b/i);
  if (enMatch) return parseInt(enMatch[1], 10);

  const ordinalMatch = t.match(/\b(\d+)(?:st|nd|rd|th)\s+season\b/i);
  if (ordinalMatch) return parseInt(ordinalMatch[1], 10);

  // الكلمات الترتيبية العربية
  if (/الأول\b|الاول\b/.test(t) && /(?:الموسم|الجزء)/.test(t)) return 1;
  if (/الثاني\b/.test(t) && /(?:الموسم|الجزء)/.test(t)) return 2;
  if (/الثالث\b/.test(t) && /(?:الموسم|الجزء)/.test(t)) return 3;
  if (/الرابع\b/.test(t) && /(?:الموسم|الجزء)/.test(t)) return 4;
  if (/الخامس\b/.test(t) && /(?:الموسم|الجزء)/.test(t)) return 5;
  if (/السادس\b/.test(t) && /(?:الموسم|الجزء)/.test(t)) return 6;
  if (/السابع\b/.test(t) && /(?:الموسم|الجزء)/.test(t)) return 7;
  if (/الثامن\b/.test(t) && /(?:الموسم|الجزء)/.test(t)) return 8;

  // أرقام في نهاية السلسلة
  const trailingNum = t.match(/\s+(\d+)$/);
  if (trailingNum && parseInt(trailingNum[1], 10) <= 20) {
    return parseInt(trailingNum[1], 10);
  }

  return null;
}

/**
 * منع التكرار والازدواجية في المواسم مع الحفاظ التام على تقدم المشاهدة واختيار أفضل تسمية
 */
export function deduplicateSeasonsList(
  seasons: AnimeSeason[],
  knownDefs?: KnownSeasonDef[] | null
): AnimeSeason[] {
  if (!seasons || seasons.length <= 1) return seasons || [];

  const seenKeys = new Map<string, AnimeSeason>();
  const order: string[] = [];

  for (let i = 0; i < seasons.length; i++) {
    const s = seasons[i];
    if (!s) continue;
    const seasonNum = extractSeasonNumber(s.title, knownDefs);
    const key = seasonNum !== null ? `season_${seasonNum}` : (s.id || `title_${normalizeSearchText(s.title)}`);

    if (!seenKeys.has(key)) {
      seenKeys.set(key, { ...s });
      order.push(key);
    } else {
      const existing = seenKeys.get(key)!;
      // دمج ذكي: نحدد أفضل عنوان
      let chosenTitle = existing.title;
      const hasArabic = (t: string) => /[\u0600-\u06FF]/.test(t || '');
      const isOfficialOrArc = (t: string) =>
        hasArabic(t) &&
        !isGenericSeasonTitle(t) &&
        (t.includes(':') || t.includes('-') || t.includes('(') || t.length > 15);

      if (isOfficialOrArc(s.title) && !isOfficialOrArc(existing.title)) {
        chosenTitle = s.title;
      } else if (isOfficialOrArc(existing.title) && !isOfficialOrArc(s.title)) {
        chosenTitle = existing.title;
      } else if (hasArabic(existing.title) && !hasArabic(s.title)) {
        // العربي دائماً يفوز على الإنجليزي (مثل "الموسم 2" يفوز على "Attack on Titan Season 2")
        chosenTitle = existing.title;
      } else if (hasArabic(s.title) && !hasArabic(existing.title)) {
        chosenTitle = s.title;
      } else {
        const isExistingGeneric = isGenericSeasonTitle(existing.title);
        const isIncomingGeneric = isGenericSeasonTitle(s.title);
        if (isExistingGeneric && !isIncomingGeneric) {
          chosenTitle = s.title;
        } else if (!isExistingGeneric && isIncomingGeneric) {
          chosenTitle = existing.title;
        } else if ((s.title || '').length > (existing.title || '').length) {
          chosenTitle = s.title;
        }
      }

      // تحديد عدد الحلقات: تفضيل القاموس المعتمد إن وجد، أو القيمة الأكبر
      let epCount = Math.max(existing.episodes || 0, s.episodes || 0);
      if (seasonNum !== null && knownDefs && knownDefs[seasonNum - 1]) {
        epCount = knownDefs[seasonNum - 1].episodes;
      }

      // الحفاظ التام على تقدم المشاهدة (الأعلى بينهما)
      const watched = Math.min(epCount || Infinity, Math.max(existing.watchedEps || 0, s.watchedEps || 0));

      seenKeys.set(key, {
        ...existing,
        title: chosenTitle,
        episodes: epCount,
        watchedEps: watched,
        airingStatus: s.airingStatus || existing.airingStatus,
        year: s.year || existing.year,
        format: s.format || existing.format,
      });
    }
  }

  return order.map(k => seenKeys.get(k)!);
}

/**
 * نموذج التصحيح الذكي للمواسم (Smart Auto-Correction Model)
 * يضمن:
 * 1. استبدال أرقام المواسم المجردة بالتسميات الرسمية بدقة
 * 2. تصحيح حلقات الموسم الأول (التي قد تكون مسجلة خطأ بمجموع كل المواسم)
 * 3. دمج ومنع أي ازدواجية في المواسم
 * 4. الحفاظ التام والكامل على تقدم المشاهدة
 */
export function smartAutoCorrectAnimeSeasons(item: AnimeItem): AnimeItem {
  if (!item) return item;
  const known = findKnownSeasonBreakdown(item);

  if (known && known.length > 0) {
    const existingSeasons = item.seasons ? deduplicateSeasonsList(item.seasons, known) : [];

    const totalEpisodesKnown = known.reduce((acc, s) => acc + s.episodes, 0);
    const totalWatched = item.status === 'done'
      ? totalEpisodesKnown
      : Math.max(item.watchedEps || 0, existingSeasons.reduce((acc, s) => acc + (s.watchedEps || 0), 0));

    let remainingWatched = totalWatched;

    const updatedSeasons: AnimeSeason[] = known.map((def, idx) => {
      const seasonNum = idx + 1;
      const matched = existingSeasons.find(s => {
        const sNum = extractSeasonNumber(s.title, known);
        return sNum === seasonNum;
      });

      let sWatched = 0;
      if (item.status === 'done') {
        sWatched = def.episodes;
      } else if (matched && matched.watchedEps !== undefined && matched.watchedEps > 0 && existingSeasons.length > 1) {
        // تقدم مشاهدة مستقل ومحدد لكل موسم
        sWatched = Math.min(def.episodes, matched.watchedEps);
        remainingWatched = Math.max(0, remainingWatched - sWatched);
      } else if (remainingWatched > 0) {
        // توزيع تسلسلي لتقدم المشاهدة الكلي
        sWatched = Math.min(def.episodes, remainingWatched);
        remainingWatched = Math.max(0, remainingWatched - sWatched);
      }

      return {
        id: matched?.id || `season_${item.id}_${seasonNum}`,
        title: def.title,
        episodes: def.episodes,
        watchedEps: sWatched,
        airingStatus: def.airingStatus || 'FINISHED',
        year: def.year || null,
        format: def.format || 'TV',
      };
    });

    const finalTotalEpisodes = updatedSeasons.reduce((acc, s) => acc + (s.episodes || 0), 0);
    const finalTotalWatched = updatedSeasons.reduce((acc, s) => acc + (s.watchedEps || 0), 0);
    const isDone = finalTotalWatched >= finalTotalEpisodes && finalTotalEpisodes > 0;
    const finalStatus = isDone ? 'done' : item.status;

    return {
      ...item,
      seasons: updatedSeasons,
      episodes: finalTotalEpisodes,
      watchedEps: finalTotalWatched,
      status: finalStatus,
    };
  }

  // إذا لم يكن هناك تعريف معتمد ولكن هناك مواسم مسجلة
  if (item.seasons && item.seasons.length > 0) {
    const cleaned = deduplicateSeasonsList(item.seasons);
    const totalEps = cleaned.reduce((acc, s) => acc + (s.episodes || 0), 0);
    const totalWatched = cleaned.reduce((acc, s) => acc + (s.watchedEps || 0), 0);
    return {
      ...item,
      seasons: cleaned,
      episodes: totalEps,
      watchedEps: item.status === 'done' ? totalEps : Math.min(totalEps, totalWatched),
    };
  }

  return item;
}

/** تهيئة مواسم العمل إذا لم تكن موجودة */
export function ensureSeasonsInitialized(item: AnimeItem, rootEpisodes?: number | null): AnimeSeason[] {
  if (item.seasons && item.seasons.length > 0) {
    return item.seasons;
  }
  const known = findKnownSeasonBreakdown(item);
  if (known && known.length > 0) {
    return buildKnownAnimeSeasons(item, known);
  }
  const ep1 = rootEpisodes && rootEpisodes > 0 ? rootEpisodes : (item.episodes > 0 ? item.episodes : 0);
  const watched1 = item.status === 'done' && ep1 > 0 ? ep1 : (ep1 > 0 ? Math.min(ep1, item.watchedEps || 0) : (item.watchedEps || 0));
  return [
    {
      id: `season_${item.id}_1`,
      title: 'الموسم 1',
      episodes: ep1,
      watchedEps: watched1,
      airingStatus: 'FINISHED',
      format: 'TV',
    },
  ];
}

/** تحديث حلقة المشاهدة لموسم محدد وإعادة احتساب إجمالي العمل والحالة تلقائياً */
export function updateSeasonEpisodeInAnime(
  item: AnimeItem,
  seasonId: string,
  watchedEps: number
): AnimeItem {
  const seasons = (item.seasons || []).map(s => {
    if (s.id !== seasonId) return s;
    const clamped = Math.max(0, Math.min(s.episodes || 0, Math.trunc(watchedEps)));
    return { ...s, watchedEps: clamped };
  });

  const totalEps = seasons.reduce((acc, s) => acc + (s.episodes || 0), 0) || item.episodes;
  const totalWatched = seasons.reduce((acc, s) => acc + (s.watchedEps || 0), 0);
  const isDone = totalWatched >= totalEps && totalEps > 0;
  const newStatus = isDone ? 'done' : totalWatched > 0 ? 'watching' : item.status;

  return {
    ...item,
    seasons,
    episodes: totalEps,
    watchedEps: totalWatched,
    status: newStatus,
    episodeStopped: isDone ? null : totalWatched > 0 ? `متوقف عند الحلقة ${totalWatched}` : item.episodeStopped,
  };
}

/** تصحيح إجمالي حلقات موسم محدد وإعادة حساب إجمالي العمل */
export function updateSeasonTotalEpisodesInAnime(
  item: AnimeItem,
  seasonId: string,
  newTotal: number,
  newTitle?: string
): AnimeItem {
  const safeTotal = Math.max(1, Math.trunc(newTotal));
  const seasons = (item.seasons || []).map(s => {
    if (s.id !== seasonId) return s;
    const newWatched = Math.min(safeTotal, s.watchedEps || 0);
    return {
      ...s,
      episodes: safeTotal,
      watchedEps: newWatched,
      title: newTitle && newTitle.trim() ? newTitle.trim() : s.title,
    };
  });

  const totalEps = seasons.reduce((acc, s) => acc + (s.episodes || 0), 0);
  const totalWatched = seasons.reduce((acc, s) => acc + (s.watchedEps || 0), 0);
  const isDone = totalWatched >= totalEps && totalEps > 0;
  const newStatus = isDone ? 'done' : totalWatched > 0 ? 'watching' : item.status;

  return {
    ...item,
    seasons,
    episodes: totalEps,
    watchedEps: totalWatched,
    status: newStatus,
    episodeStopped: isDone ? null : totalWatched > 0 ? `متوقف عند الحلقة ${totalWatched}` : item.episodeStopped,
  };
}

/** إكمال موسم محدد بنقرة واحدة */
export function completeSeasonInAnime(item: AnimeItem, seasonId: string): AnimeItem {
  const seasons = (item.seasons || []).map(s => {
    if (s.id !== seasonId) return s;
    return { ...s, watchedEps: s.episodes };
  });

  const totalEps = seasons.reduce((acc, s) => acc + (s.episodes || 0), 0) || item.episodes;
  const totalWatched = seasons.reduce((acc, s) => acc + (s.watchedEps || 0), 0);
  const isDone = totalWatched >= totalEps && totalEps > 0;
  const newStatus = isDone ? 'done' : item.status;

  return {
    ...item,
    seasons,
    episodes: totalEps,
    watchedEps: totalWatched,
    status: newStatus,
    episodeStopped: isDone ? null : item.episodeStopped,
  };
}

/** إضافة موسم مخصص للعمل */
export function addCustomSeasonToAnime(
  item: AnimeItem,
  customTitle?: string,
  customEpisodes?: number
): AnimeItem {
  const existing = item.seasons || [];
  const nextNum = existing.length + 1;
  const newSeason: AnimeSeason = {
    id: `season_${item.id}_${Date.now()}_${nextNum}`,
    title: customTitle?.trim() || `الموسم ${nextNum}`,
    episodes: customEpisodes && customEpisodes > 0 ? customEpisodes : 12,
    watchedEps: 0,
    airingStatus: 'FINISHED',
    format: 'TV',
  };
  const updatedSeasons = [...existing, newSeason];
  const totalEps = updatedSeasons.reduce((acc, s) => acc + (s.episodes || 0), 0);
  const totalWatched = updatedSeasons.reduce((acc, s) => acc + (s.watchedEps || 0), 0);

  return {
    ...item,
    seasons: updatedSeasons,
    episodes: totalEps,
    watchedEps: totalWatched,
  };
}

/** إضافة المواسم المرصودة من AniList تلقائياً مع فصل الحلقات وتصحيح الموسم الأول */
export function autoAddDetectedSeasons(
  item: AnimeItem,
  info: SeasonInfo
): { updatedItem: AnimeItem; addedSeasons: AnimeSeason[] } {
  const addedSeasons: AnimeSeason[] = [];
  const known = findKnownSeasonBreakdown(item);

  let currentSeasons: AnimeSeason[] = item.seasons ? [...item.seasons] : [];

  if (currentSeasons.length === 0) {
    const ep1 = info.rootEpisodes && info.rootEpisodes > 0 ? info.rootEpisodes : (item.episodes > 0 ? item.episodes : 0);
    const watched1 = item.status === 'done' && ep1 > 0 ? ep1 : (ep1 > 0 ? Math.min(ep1, item.watchedEps || 0) : (item.watchedEps || 0));
    currentSeasons = [
      {
        id: `season_${item.id}_1`,
        title: 'الموسم 1',
        episodes: ep1,
        watchedEps: watched1,
        airingStatus: 'FINISHED',
        format: 'TV',
      },
    ];
  } else if (info.rootEpisodes && info.rootEpisodes > 0 && currentSeasons[0].episodes !== info.rootEpisodes) {
    currentSeasons[0] = {
      ...currentSeasons[0],
      episodes: info.rootEpisodes,
      watchedEps: Math.min(info.rootEpisodes, currentSeasons[0].watchedEps || 0),
    };
  }

  const sequels = info.detectedSequels || [];
  for (const seq of sequels) {
    const seqNum = extractSeasonNumber(seq.title, known);
    const existingIndex = currentSeasons.findIndex(s => {
      if (seq.anilistId && s.anilistId === seq.anilistId) return true;
      const sNum = extractSeasonNumber(s.title, known);
      if (seqNum !== null && sNum !== null && seqNum === sNum) return true;
      return normalizeSearchText(s.title) === normalizeSearchText(seq.title);
    });

    if (existingIndex === -1) {
      const newSeason: AnimeSeason = {
        id: `season_${item.id}_${seq.anilistId || Date.now()}_${currentSeasons.length + 1}`,
        title: seq.title,
        episodes: seq.episodes && seq.episodes > 0 ? seq.episodes : 12,
        watchedEps: 0,
        airingStatus: seq.status || 'FINISHED',
        year: seq.year || null,
        format: seq.format || 'TV',
        anilistId: seq.anilistId,
      };
      currentSeasons.push(newSeason);
      addedSeasons.push(newSeason);
    }
  }

  const dedupedSeasons = deduplicateSeasonsList(currentSeasons, known);

  const totalEpisodes = dedupedSeasons.reduce((acc, s) => acc + (s.episodes || 0), 0);
  const totalWatched = dedupedSeasons.reduce((acc, s) => acc + (s.watchedEps || 0), 0);
  const isDone = totalWatched >= totalEpisodes && totalEpisodes > 0;
  const newStatus = isDone ? 'done' : totalWatched > 0 ? 'watching' : item.status;

  const updatedItem: AnimeItem = {
    ...item,
    seasons: dedupedSeasons,
    episodes: totalEpisodes,
    watchedEps: totalWatched,
    status: newStatus,
  };

  return { updatedItem, addedSeasons };
}

/* ─────────────────────────────────────────────────────────────
   Sanitize, Merge & Search
   ───────────────────────────────────────────────────────────── */

/**
 * يزيل التكرار ويضمن معرّفات فريدة ويطبق تصحيح المواسم الذكي.
 * syncWith: بيانات أولية تُستخدم (عند التحميل فقط) لمزامنة التقييم العالمي والملخص والتصنيف القديم.
 */
export function sanitizeAndDeduplicate(items: AnimeItem[], syncWith?: AnimeItem[]): AnimeItem[] {
  if (!Array.isArray(items)) return [];
  const seenNames = new Set<string>();
  const seenIds = new Set<number>();
  const result: AnimeItem[] = [];
  let nextAutoId = 1;

  for (const item of items) {
    if (!item) continue;
    const enLower = lower(item.nameEn);
    const arLower = lower(item.name);
    const key = enLower || arLower;
    let finalItem: AnimeItem = smartAutoCorrectAnimeSeasons({ ...item });

    if (syncWith) {
      const match = syncWith.find(
        init => (init.nameEn && lower(init.nameEn) === enLower) || (init.name && lower(init.name) === arLower)
      );
      if (match) {
        if ((finalItem.category === 'watchlater' || finalItem.category === 'misc') && match.category && match.category !== 'watchlater' && match.category !== 'misc') {
          finalItem.category = match.category;
        }
        if (!finalItem.synopsis && match.synopsis) finalItem.synopsis = match.synopsis;
        if (match.globalRating) finalItem.globalRating = match.globalRating;
        if (finalItem.status === 'watchlater' || finalItem.status === 'upcoming') finalItem.rating = null;
      }
    }

    if (finalItem.category === 'misc') {
      const text = `${enLower} ${arLower} ${lower(finalItem.synopsis)}`;
      if (/monogatari|مونوغاتاري|psycho|mystery|horror|غموض|نفسي|رعب/.test(text)) {
        finalItem.category = 'psychological';
      } else if (/chihayafuru|شيهيافورو|nakamura|klutzy|lara|لارا|romance|school|slice|رومانسي|مدرس|دافئ/.test(text)) {
        finalItem.category = 'romance';
      } else if (/titan|war|history|epic|heavy|حرب|ملحم|تاريخ/.test(text)) {
        finalItem.category = 'heavy';
      } else {
        finalItem.category = 'action';
      }
    }

    if (key && seenNames.has(key)) continue;
    if (key) seenNames.add(key);

    let id = Number(finalItem.id);
    if (!id || seenIds.has(id)) {
      while (seenIds.has(nextAutoId)) nextAutoId++;
      id = nextAutoId;
    }
    seenIds.add(id);
    if (id >= nextAutoId) nextAutoId = id + 1;
    result.push({ ...finalItem, id });
  }
  return result;
}

/** دمج الأعمال الجديدة من البيانات الأولية (مع تجاهل ما حذفه المستخدم) */
export function mergeInitialItems(
  saved: AnimeItem[],
  initial: AnimeItem[],
  isDeleted: (item: AnimeItem) => boolean
): AnimeItem[] {
  const merged = [...saved];
  for (const init of initial) {
    if (isDeleted(init)) continue;
    const exists = merged.some(
      m =>
        (m.nameEn && init.nameEn && lower(m.nameEn) === lower(init.nameEn)) ||
        (m.name && init.name && lower(m.name) === lower(init.name))
    );
    if (!exists) merged.push(init);
  }
  return merged;
}

/**
 * بحث عن عمل بالاسم: تطابق كامل أولاً ثم جزئي.
 * يتجاهل الأسماء الفارغة والأسماء القصيرة جداً في المطابقة العكسية.
 */
export function findAnimeIndex(list: AnimeItem[], titleQuery: string): number {
  const q = normalizeSearchText(titleQuery);
  if (!q) return -1;
  const fields = (a: AnimeItem) => [
    normalizeSearchText(a.name),
    normalizeSearchText(a.nameEn),
  ].filter(Boolean);
  const exact = list.findIndex(a => fields(a).some(value => value === q));
  if (exact !== -1) return exact;

  const tokens = q.split(' ').filter(Boolean);
  return list.findIndex(a => {
    const titles = fields(a);
    return titles.some(value => {
      if (value.includes(q)) return true;
      const titleTokens = value.split(' ').filter(Boolean);

      const allTitleWordsInQuery =
        titleTokens.length > 1 && titleTokens.every(token => tokens.includes(token));
      if (allTitleWordsInQuery) return true;

      if (tokens.length > 1 && tokens.every(token => value.includes(token))) return true;
      return titleTokens.length === 1 && titleTokens[0].length >= 3 && tokens.includes(titleTokens[0]);
    });
  });
}

/** دمج بيانات المواسم من المصدر مع تقدم المستخدم، مع الحفاظ على المواسم المخصصة يدوياً. */
export function reconcileSeasonProgress(
  item: AnimeItem,
  incoming: AnimeSeasonProgress[],
): AnimeSeasonProgress[] {
  const previous = item.seasonProgress || [];
  const legacyAggregate = previous.find(part => part.key.startsWith('manual:legacy:')) || null;
  const priorParts = previous.filter(part => !part.key.startsWith('manual:legacy:'));
  const used = new Set<string>();
  const hasPreviousBreakdown = priorParts.length > 0;
  let remaining = hasPreviousBreakdown
    ? 0
    : Math.max(0, Number(legacyAggregate?.watchedEpisodes ?? item.watchedEps) || 0);
  const normalize = (s: string | null | undefined) => normalizeSearchText(s);
  const rows: AnimeSeasonProgress[] = incoming.map((part, index): AnimeSeasonProgress => {
    const old = priorParts.find(candidate =>
      !used.has(candidate.key) &&
      (
        (part.anilistId != null && candidate.anilistId === part.anilistId) ||
        candidate.key === part.key ||
        (
          normalize(candidate.title) !== '' &&
          normalize(candidate.title) === normalize(part.title) &&
          (candidate.format || '') === (part.format || '')
        )
      )
    );
    if (old) used.add(old.key);

    let watched = old
      ? Math.max(0, Math.trunc(Number(old.watchedEpisodes) || 0))
      : 0;
    if (!old && !hasPreviousBreakdown && part.includeInSeriesTotal && remaining > 0) {
      if (part.episodes > 0) {
        const available = part.releasedEpisodes == null
          ? part.episodes
          : Math.min(part.episodes, Math.max(0, part.releasedEpisodes));
        watched = Math.min(available, remaining);
        remaining -= watched;
      } else if (part.releasedEpisodes !== 0 && part.status !== 'NOT_YET_RELEASED') {
        watched = remaining;
        remaining = 0;
      }
    }
    const isManualPart = old?.source === 'Manual';
    const total = isManualPart ? Math.max(0, Math.trunc(old.episodes)) : part.episodes;
    const safeTotal = Math.max(0, total);
    const countable = isManualPart ? old.includeInSeriesTotal : part.includeInSeriesTotal;

    return {
      ...part,
      key: old?.key || part.key || `anilist-index:${index}`,
      title: isManualPart && old.title.trim() ? old.title : part.title,
      format: part.format || old?.format || null,
      startDate: part.startDate || old?.startDate || null,
      episodes: safeTotal,
      releasedEpisodes: isManualPart ? old.releasedEpisodes : part.releasedEpisodes,
      episodeMinutes: isManualPart && old.episodeMinutes ? old.episodeMinutes : (part.episodeMinutes ?? old?.episodeMinutes ?? null),
      watchedEpisodes: Math.min(safeTotal || watched, watched),
      includeInSeriesTotal: countable,
      source: isManualPart ? 'Manual' : 'AniList',
    };
  });

  priorParts.forEach(old => {
    if (used.has(old.key)) return;
    if (old.source === 'Manual') rows.push({ ...old });
  });
  return rows;
}

/** تحويل نص التصنيف (عربي/إنجليزي) إلى قيمة التصنيف */
export function parseCategory(raw: string, fallback: AnimeCategory = 'action'): AnimeCategory {
  const c = lower(raw);
  if (c.includes('sports') || c.includes('رياض')) return 'sports';
  if (c.includes('horror') || c.includes('رعب')) return 'horror';
  if (c.includes('mystery') || c.includes('غموض')) return 'mystery';
  if (c.includes('thriller') || c.includes('suspense') || c.includes('تشويق') || c.includes('إثارة')) return 'thriller';
  if (c.includes('mecha') || c.includes('ميكا')) return 'mecha';
  if (c.includes('music') || c.includes('موسيق')) return 'music';
  if (c.includes('sci-fi') || c.includes('scifi') || c.includes('خيال علمي')) return 'scifi';
  if (c.includes('slice') || c.includes('شريحة')) return 'slice_of_life';
  if (c.includes('supernatural') || c.includes('خارق')) return 'supernatural';
  if (c.includes('fantasy') || c.includes('فانتازيا') || c.includes('سحر')) return 'fantasy';
  if (c.includes('comedy') || c.includes('كوميد')) return 'comedy';
  if (c.includes('adventure') || c.includes('مغامر')) return 'adventure';
  if (c.includes('psychological') || c.includes('نفسي')) return 'psychological';
  if (c.includes('romance') || c.includes('رومانسي') || c.includes('حب')) return 'romance';
  if (c.includes('drama') || c.includes('دراما')) return 'drama';
  if (c.includes('action') || c.includes('أكشن') || c.includes('اكشن') || c.includes('قتال')) return 'action';
  if (c.includes('heavy') || c.includes('عمالقة') || c.includes('ثقيل')) return 'heavy';
  if (c.includes('classic') || c.includes('كلاسيك')) return 'classic';
  if (c.includes('watchlater') || c.includes('لاحق') || c.includes('انتظار')) return 'watchlater';
  if (c.includes('secret') || c.includes('كتمان')) return 'secret';
  if (c.includes('misc') || c.includes('متفرق') || c.includes('متنوع')) return 'misc';
  return fallback;
}

/**
 * يوزّع التقدم الإجمالي على تفاصيل المواسم بترتيبها، مع إبقاء الأفلام/الأجزاء
 * المستبعدة من إجمالي السلسلة دون تغيير. الصف ذو الإجمالي المجهول يستوعب
 * التقدم المتبقي بدلاً من إسقاطه.
 */
export function syncSeasonProgressWatched(
  parts: AnimeSeasonProgress[] | null | undefined,
  watchedTotal: number
): AnimeSeasonProgress[] | null {
  if (!parts?.length) return null;
  let remaining = Math.max(0, Math.trunc(Number(watchedTotal) || 0));
  return parts.map(part => {
    if (!part.includeInSeriesTotal) return { ...part };
    const capacity = Math.max(0, Math.trunc(Number(part.episodes) || 0));
    const watchedEpisodes = capacity > 0
      ? Math.min(capacity, remaining)
      : remaining;
    remaining = Math.max(0, remaining - watchedEpisodes);
    return { ...part, watchedEpisodes };
  });
}

/** تطبيق تحديث التقدم/الحالة على عمل مع إبقاء الإجمالي وتفاصيل المواسم متزامنين. */
export function applyProgress(
  target: AnimeItem,
  episodeNum?: number | null,
  newStatus?: AnimeStatus | null
): AnimeItem {
  const next = { ...target };
  const knownSeasonTotal = (next.seasonProgress || [])
    .filter(part => part.includeInSeriesTotal)
    .reduce((sum, part) => sum + Math.max(0, Number(part.episodes) || 0), 0);

  if (episodeNum !== null && episodeNum !== undefined && Number.isFinite(episodeNum)) {
    const requested = Math.max(0, Math.trunc(episodeNum));
    const total = next.episodes > 0 ? next.episodes : knownSeasonTotal;
    next.watchedEps = total > 0 ? Math.min(total, requested) : requested;
    next.episodeStopped = next.watchedEps > 0 ? `متوقف عند الحلقة ${next.watchedEps}` : null;
  }

  if (newStatus) {
    next.status = newStatus;
    if (newStatus === 'done') {
      const total = next.episodes > 0 ? next.episodes : knownSeasonTotal;
      if (total > 0) next.watchedEps = total;
      next.episodeStopped = null;
    }
  } else if (next.episodes > 0 && next.watchedEps >= next.episodes) {
    next.status = 'done';
    next.episodeStopped = null;
  } else if (next.watchedEps > 0) {
    next.status = 'watching';
  }

  const synced = syncSeasonProgressWatched(next.seasonProgress, next.watchedEps);
  if (synced) next.seasonProgress = synced;
  return next;
}

/** يحوّل نتيجة الفحص إلى بطاقة "الجدول المرتقب" القديمة (nextRelease) */
export function seasonInfoToNextRelease(info: SeasonInfo): NextReleaseInfo | null {
  const fmt = (info.format && FORMAT_LABELS[info.format]) || 'جزء جديد';
  const title = info.isSelf ? 'العمل نفسه' : info.title || fmt;
  switch (info.kind) {
    case 'airing':
      return {
        type: 'يُعرض حالياً',
        title,
        date: info.nextEpisode && info.nextAiringAt
          ? `الحلقة ${info.nextEpisode}: ${formatArabicDate(new Date(info.nextAiringAt * 1000).toISOString().slice(0, 10))}`
          : 'يُعرض الآن',
      };
    case 'upcoming':
      return { type: `${fmt} مرتقب`, title, date: formatArabicDate(info.date) || 'قريباً' };
    case 'announced':
      return { type: 'معلن — قيد الإنتاج', title, date: info.date ? `متوقع ${info.date.slice(0, 4)}` : 'بدون موعد' };
    case 'hiatus':
      return { type: 'متوقف مؤقتاً', title, date: describeSeasonInfo(info) };
    default:
      return null;
  }
}

/** دمج نتيجة فحص المواسم في العمل وتحديث قائمة المواسم بدقة */
export function applySeasonInfo(item: AnimeItem, info: SeasonInfo): AnimeItem {
  if (info.kind === 'not_found') {
    return { ...item, seasonInfo: info };
  }
  let base: AnimeItem = {
    ...item,
    seasonInfo: info,
    anilistId: info.anilistId ?? item.anilistId ?? null,
    nextRelease: seasonInfoToNextRelease(info),
  };

  if (info.detectedSequels && info.detectedSequels.length > 0) {
    const { updatedItem } = autoAddDetectedSeasons(base, info);
    base = updatedItem;
  }
  return base;
}

const LEGACY_WRONG_NAMES = new Set([
  'noble fighter',
  'earth hawks',
  'thunder',
  'tamon-kun ima goro dotchi',
  'kurayukaba & kuramerukagari',
  'yakuza fiancé',
  'your name. (kimi no na wa)',
]);

/**
 * مزامنة تصحيحات الأسماء والمعرّفات وتدقيق المواسم من البيانات الأولية
 * إلى السجل المحفوظ سابقاً في المتصفح/الخادم دون المساس بتقييم أو حالة المستخدم.
 */
export function syncKnownMetadataCorrections(items: AnimeItem[], initialItems: AnimeItem[]): AnimeItem[] {
  const byId = new Map(initialItems.map(item => [item.id, item]));
  return items
    .filter(item =>
      !(item.id === 129 && item.nameEn === 'Extra Ledger Work' && (item.watchedEps || 0) === 0) &&
      !/^ابحث عنه/i.test((item.name || '').trim())
    )
    .map(item => {
      const seed = byId.get(item.id);
      if (!seed) return item;
      const oldNameEn = (item.nameEn || '').trim().toLowerCase();
      const hasLegacyName = LEGACY_WRONG_NAMES.has(oldNameEn);
      const needsAuditSync = !item.episodeAuditAt && Boolean(seed.episodeAuditAt);
      const needsSeasonSync = (!item.seasonProgress || item.seasonProgress.length === 0) && Boolean(seed.seasonProgress?.length);
      const needsReleasedFix = seed.releasedEpisodes != null && item.releasedEpisodes == null;
      const needsOngoingTotalFix =
        (item.id === 8 || item.id === 12) &&
        seed.episodes > (item.episodes || 0);
      const needsPosterSync = !item.imageUrl && Boolean(seed.imageUrl);
      const needsDoneMovieFix =
        (item.id === 4 || item.id === 109 || item.id === 142) &&
        item.status === 'done' &&
        (item.watchedEps || 0) === 0 &&
        seed.watchedEps > 0;

      if (!hasLegacyName && !needsAuditSync && !needsSeasonSync && !needsReleasedFix && !needsOngoingTotalFix && !needsDoneMovieFix && !needsPosterSync) {
        return item;
      }

      return {
        ...item,
        name: hasLegacyName && item.id === 42 ? seed.name : item.name,
        nameEn: hasLegacyName ? seed.nameEn : item.nameEn,
        imageUrl: item.imageUrl || seed.imageUrl || null,
        anilistId: seed.anilistId ?? item.anilistId ?? null,
        malId: seed.malId ?? item.malId ?? null,
        mediaFormat: seed.mediaFormat ?? item.mediaFormat ?? null,
        episodes: hasLegacyName || needsOngoingTotalFix ? seed.episodes : item.episodes,
        releasedEpisodes: seed.releasedEpisodes ?? item.releasedEpisodes ?? null,
        watchedEps: needsDoneMovieFix ? seed.watchedEps : item.watchedEps,
        episodeAuditAt: seed.episodeAuditAt ?? item.episodeAuditAt ?? null,
        episodeAuditSourceLabel: seed.episodeAuditSourceLabel ?? item.episodeAuditSourceLabel ?? null,
        episodeAuditSourceUrl: seed.episodeAuditSourceUrl ?? item.episodeAuditSourceUrl ?? null,
        episodeAuditNote: seed.episodeAuditNote ?? item.episodeAuditNote ?? null,
        seasonProgress: needsSeasonSync || hasLegacyName ? (seed.seasonProgress ?? item.seasonProgress ?? null) : item.seasonProgress,
      };
    });
}
