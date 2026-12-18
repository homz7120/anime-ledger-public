/**
 * التخزين المحلي (localStorage): مفاتيح السجل، سجل المحذوفات، والترحيلات لمرة واحدة.
 * كل الدوال آمنة: لا ترمي أخطاء إذا كان التخزين غير متاح (وضع التصفح الخاص مثلاً).
 */
import { AnimeItem } from '../types';
import { findKnownSeasonBreakdown, buildKnownAnimeSeasons } from '../data/knownSeasonBreakdowns';

export const STORAGE_KEY = 'anime_ledger_v12_2_data';
export const LEGACY_STORAGE_KEY = 'anime_ledger_v12_1_data';
export const DELETED_KEY = 'anime_ledger_deleted_titles';
export const MIGRATION_KEY = 'anime_ledger_migrations_v2';
export const SEASON1_MIGRATION_KEY = 'anime_ledger_season_dedup_v3';
export const SEASON_CHECK_KEY = 'anime_ledger_last_season_check';

export function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* التخزين ممتلئ أو غير متاح */
  }
}

export function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function loadSavedList(): AnimeItem[] | null {
  const candidateKeys = [
    STORAGE_KEY,
    'anime_ledger_v12_6_data',
    'anime_ledger_v12_5_data',
    'anime_ledger_v12_4_data',
    'anime_ledger_v12_3_data',
    LEGACY_STORAGE_KEY,
  ];
  let raw: string | null = null;
  for (const k of candidateKeys) {
    const val = safeGet(k);
    if (val) {
      raw = val;
      break;
    }
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveList(list: AnimeItem[]): void {
  safeSet(STORAGE_KEY, JSON.stringify(list));
}

/* ───────────── سجل المحذوفات (حتى لا تعود من البيانات الأولية) ───────────── */

const keysOf = (item: { name?: string; nameEn?: string }) =>
  [item.nameEn, item.name].map(s => (s || '').toLowerCase().trim()).filter(Boolean);

export function loadDeletedTitles(): Set<string> {
  try {
    const arr = JSON.parse(safeGet(DELETED_KEY) || '[]');
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveDeletedTitles(set: Set<string>) {
  safeSet(DELETED_KEY, JSON.stringify([...set]));
}

export function rememberDeleted(item: { name?: string; nameEn?: string }): void {
  const set = loadDeletedTitles();
  keysOf(item).forEach(k => set.add(k));
  saveDeletedTitles(set);
}

export function forgetDeleted(item: { name?: string; nameEn?: string }): void {
  const set = loadDeletedTitles();
  let changed = false;
  keysOf(item).forEach(k => {
    if (set.delete(k)) changed = true;
  });
  if (changed) saveDeletedTitles(set);
}

export function isDeleted(item: { name?: string; nameEn?: string }, deleted: Set<string>): boolean {
  return keysOf(item).some(k => deleted.has(k));
}

/* ───────────── ترحيلات لمرة واحدة ───────────── */

export function markMigrationsDone(): void {
  safeSet(MIGRATION_KEY, new Date().toISOString());
}

/**
 * إصلاحات قديمة لبيانات محفوظة سابقاً. تعمل مرة واحدة فقط لكل متصفح،
 * حتى لا تُلغى تعديلات المستخدم اللاحقة.
 */
export function applyOneTimeMigrations(items: AnimeItem[]): AnimeItem[] {
  if (safeGet(MIGRATION_KEY)) return items;
  const result: AnimeItem[] = [];
  for (const item of items) {
    if (!item) continue;
    const en = (item.nameEn || '').toLowerCase();
    const ar = item.name || '';
    if (en.includes('takamine') || ar.includes('تاكاميني') || en.includes('please put them on')) continue;
    if (en.includes('kamisama') || ar.includes('كاميساما') || ar.includes('قبلة الآلهة')) {
      result.push({ ...item, status: 'done', watchedEps: item.episodes || 25, episodeStopped: null });
    } else if (en.includes('karakuri') || ar.includes('كاراكوري')) {
      result.push({ ...item, status: 'done', watchedEps: item.episodes || 36, episodeStopped: null });
    } else if (en.includes('polar opposites') || en.includes('seihantai') || ar.includes('متناقضان')) {
      result.push({
        ...item,
        status: 'done',
        episodes: 24,
        watchedEps: 24,
        episodeStopped: null,
        synopsis: 'متناقضات يقعان في الحب — ديناميكية لطيفة وطبيعية بين سوزوكي وتاني (24 حلقة مكتملة للموسمين الأول والثاني).',
      });
    } else {
      result.push(item);
    }
  }
  markMigrationsDone();
  return result;
}

import { deduplicateSeasonsList, smartAutoCorrectAnimeSeasons } from './animeList';

export const SEASONS_NAMING_DEDUP_MIGRATION_KEY = 'anime_ledger_official_naming_dedup_v4';

/**
 * تطبيق التسميات الرسمية بدلاً من أرقام المواسم المجردة، وإزالة أي تكرار مع الحفاظ التام على تقدم المشاهدة
 */
export function applyOfficialNamingAndDedupMigration(items: AnimeItem[]): AnimeItem[] {
  if (safeGet(SEASONS_NAMING_DEDUP_MIGRATION_KEY)) return items;
  const result: AnimeItem[] = [];
  for (const item of items) {
    if (!item) continue;
    result.push(smartAutoCorrectAnimeSeasons(item));
  }
  safeSet(SEASONS_NAMING_DEDUP_MIGRATION_KEY, new Date().toISOString());
  return result;
}

/**
 * إصلاح وتصحيح حلقات الموسم الأول وإزالة أي ازدواجية أو تكرار في المواسم للأعمال المخزنة
 */
export function applySeasonOneCorrectionMigration(items: AnimeItem[]): AnimeItem[] {
  if (safeGet(SEASON1_MIGRATION_KEY)) return items;
  const result: AnimeItem[] = [];
  for (const item of items) {
    if (!item) continue;
    let seasons = item.seasons ? deduplicateSeasonsList(item.seasons) : undefined;
    const known = findKnownSeasonBreakdown(item);

    if (known && known.length > 0) {
      if (!seasons || seasons.length === 0) {
        seasons = buildKnownAnimeSeasons(item, known);
      } else if (seasons[0] && seasons[0].episodes > known[0].episodes) {
        seasons = seasons.map((s, idx) => {
          if (idx === 0) {
            return {
              ...s,
              episodes: known[0].episodes,
              watchedEps: Math.min(s.watchedEps || 0, known[0].episodes),
            };
          }
          return s;
        });
      }
    }

    if (seasons && seasons.length > 0) {
      seasons = deduplicateSeasonsList(seasons);
      const totalEps = seasons.reduce((acc, s) => acc + (s.episodes || 0), 0);
      const totalWatched = seasons.reduce((acc, s) => acc + (s.watchedEps || 0), 0);
      result.push({
        ...item,
        seasons,
        episodes: totalEps,
        watchedEps: item.status === 'done' ? totalEps : totalWatched,
      });
    } else {
      result.push(item);
    }
  }
  safeSet(SEASON1_MIGRATION_KEY, new Date().toISOString());
  return result;
}
