/** Ledger state and mutation operations (add, progress, status, rating, category, delete, seasons). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimeCategory, AnimeItem, AnimeSeasonProgress, AnimeStatus, CategorySystem, LegacyAnimeCategory, SeasonInfo } from '../types';
import { INITIAL_ANIME_DATA } from '../data/initialAnime';
import { applyVerifiedEpisodeAudits } from '../data/episodeAudits';
import {
  applyApprovedRecategorizations,
  getEffectiveDisplayCategory,
  isAssignableCategory,
  LEGACY_ASSIGNABLE_CATEGORIES,
  normalizeCategorySlug,
} from '../lib/categories';
import {
  DELETED_KEY,
  STORAGE_KEY,
  applyOneTimeMigrations,
  forgetDeleted,
  isDeleted,
  loadDeletedTitles,
  loadSavedList,
  markMigrationsDone,
  rememberDeleted,
  safeGet,
  safeRemove,
  safeSet,
  saveList,
} from '../lib/storage';
import { getCurrentLanguage, getLocalizedCategoryLabel, tCurrent } from '../lib/i18n';
import {
  applyProgress,
  applySeasonInfo,
  findAnimeIndex,
  mergeInitialItems,
  parseCategory,
  reconcileSeasonProgress,
  sanitizeAndDeduplicate,
  syncKnownMetadataCorrections,
} from '../lib/animeList';

export type NewAnime = Omit<AnimeItem, 'id'>;

const LEDGER_UPDATED_AT_KEY = 'anime_dashboard_ledger_updated_at_v1';
const METADATA_SYNC_KEY = 'anime_dashboard_metadata_sync_v15_4';

function loadInitialState(): AnimeItem[] {
  const saved = loadSavedList();
  if (saved) {
    const migrated = applyOneTimeMigrations(saved);
    const deleted = loadDeletedTitles();
    const merged = mergeInitialItems(migrated, INITIAL_ANIME_DATA, item => isDeleted(item, deleted));
    const corrected = applyVerifiedEpisodeAudits(merged);
    const shouldSyncMetadata = safeGet(METADATA_SYNC_KEY) !== 'true';
    const synced = shouldSyncMetadata ? syncKnownMetadataCorrections(corrected, INITIAL_ANIME_DATA) : corrected;
    if (shouldSyncMetadata) safeSet(METADATA_SYNC_KEY, 'true');
    return sanitizeAndDeduplicate(synced, INITIAL_ANIME_DATA);
  }
  // Fresh start: no legacy data migration needed
  markMigrationsDone();
  safeSet(METADATA_SYNC_KEY, 'true');
  const corrected = applyVerifiedEpisodeAudits(INITIAL_ANIME_DATA);
  return sanitizeAndDeduplicate(corrected, corrected);
}

export type SyncStatus = 'idle' | 'saving' | 'saved' | 'offline';

export interface UseAnimeLedgerOptions {
  onDeletedAdded?: (titles: string[]) => void;
  onDeletedRemoved?: (titles: string[]) => void;
  onDeletedCleared?: () => void;
}

export function useAnimeLedger(
  authUserId: string | null = null,
  options: UseAnimeLedgerOptions = {}
) {
  const [animeList, setAnimeList] = useState<AnimeItem[]>(loadInitialState);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const listRef = useRef(animeList);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSync = useRef<{ authUserId: string; updatedAt: string; body: string } | null>(null);
  const activeUserId = useRef(authUserId);
  activeUserId.current = authUserId;
  const hydratedFromServer = useRef(false);
  const skipNextServerPush = useRef(false);
  const previousAuthUserId = useRef<string | null>(null);

  const flushPendingSync = useCallback((keepalive: boolean) => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = null;
    const pending = pendingSync.current;
    if (!pending) return;
    pendingSync.current = null;
    fetch('/api/ledger', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: pending.body,
      keepalive,
    })
      .then(res => {
        if (activeUserId.current !== pending.authUserId) return;
        if (res.ok) {
          setSyncStatus('saved');
          setLastSyncedAt(pending.updatedAt);
        } else {
          setSyncStatus('offline');
        }
      })
      .catch(() => {
        if (activeUserId.current === pending.authUserId) setSyncStatus('offline');
      });
  }, []);

  useEffect(() => {
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') flushPendingSync(true);
    };
    const flushOnPageHide = () => flushPendingSync(true);
    window.addEventListener('pagehide', flushOnPageHide);
    document.addEventListener('visibilitychange', flushWhenHidden);
    return () => {
      window.removeEventListener('pagehide', flushOnPageHide);
      document.removeEventListener('visibilitychange', flushWhenHidden);
    };
  }, [flushPendingSync]);

  useEffect(() => {
    if (!authUserId) saveList(animeList);
  }, [animeList, authUserId]);

  useEffect(() => {
    if (!authUserId) return;
    if (!hydratedFromServer.current) return;
    if (skipNextServerPush.current) {
      skipNextServerPush.current = false;
      return;
    }
    const updatedAt = new Date().toISOString();
    safeSet(`${LEDGER_UPDATED_AT_KEY}:${authUserId}`, updatedAt);
    setSyncStatus('saving');
    if (syncTimer.current) clearTimeout(syncTimer.current);
    pendingSync.current = {
      authUserId,
      updatedAt,
      body: JSON.stringify({ animeList, updatedAt }),
    };
    syncTimer.current = setTimeout(() => flushPendingSync(false), 500);
    return () => {
      if (syncTimer.current) clearTimeout(syncTimer.current);
      syncTimer.current = null;
      if (pendingSync.current?.authUserId === authUserId) pendingSync.current = null;
    };
  }, [animeList, authUserId, flushPendingSync]);

  useEffect(() => {
    let active = true;
    hydratedFromServer.current = false;
    setHydrated(false);

    if (!authUserId) {
      skipNextServerPush.current = true;
      if (previousAuthUserId.current) {
        const localList = loadInitialState();
        listRef.current = localList;
        setAnimeList(localList);
      }
      previousAuthUserId.current = null;
      setLastSyncedAt(null);
      setSyncStatus('idle');
      return;
    }
    previousAuthUserId.current = authUserId;
    listRef.current = [];
    setAnimeList([]);

    const syncInitial = async () => {
      try {
        const res = await fetch('/api/ledger');
        if (!res.ok || !active) {
          if (active) setSyncStatus('offline');
          hydratedFromServer.current = true;
          if (active) setHydrated(true);
          return;
        }
        const data = await res.json();
        if (!active) return;

        const serverList = Array.isArray(data?.animeList) ? data.animeList : [];
        const normalized = sanitizeAndDeduplicate(
          syncKnownMetadataCorrections(applyVerifiedEpisodeAudits(serverList), INITIAL_ANIME_DATA),
          INITIAL_ANIME_DATA
        );
        skipNextServerPush.current = true;
        listRef.current = normalized;
        setAnimeList(normalized);
        if (typeof data?.updatedAt === 'string') {
          safeSet(`${LEDGER_UPDATED_AT_KEY}:${authUserId}`, data.updatedAt);
          setLastSyncedAt(data.updatedAt);
        } else {
          setLastSyncedAt(null);
        }
        setSyncStatus('saved');
      } catch {
        if (active) setSyncStatus('offline');
      } finally {
        if (active) {
          hydratedFromServer.current = true;
          setHydrated(true);
        }
      }
    };
    syncInitial();
    return () => {
      active = false;
      if (syncTimer.current) clearTimeout(syncTimer.current);
    };
  }, [authUserId]);

  const commit = useCallback((next: AnimeItem[]) => {
    listRef.current = next;
    setAnimeList(next);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMessage(null), 3500);
  }, []);

  const nextId = () => Math.max(0, ...listRef.current.map(a => a.id || 0)) + 1;

  /* ───── Add ───── */

  const addAnime = useCallback(
    async (anime: NewAnime): Promise<AnimeItem> => {
      const newAnime: AnimeItem = { ...anime, id: nextId() };
      forgetDeleted(newAnime);
      optionsRef.current?.onDeletedRemoved?.([newAnime.name, newAnime.nameEn].filter(Boolean));
      commit(sanitizeAndDeduplicate([newAnime, ...listRef.current]));
      showToast(tCurrent('toast.animeAdded', { name: newAnime.name }));
      return newAnime;
    },
    [commit, showToast]
  );

  const addMultipleAnime = useCallback(
    async (items: NewAnime[]): Promise<AnimeItem[]> => {
      if (!items || items.length === 0) return [];
      let id = nextId();
      const created = items.map(it => ({ ...it, id: id++ }));
      created.forEach(forgetDeleted);
      const removedTitles = created.flatMap(it => [it.name, it.nameEn].filter(Boolean));
      if (removedTitles.length > 0) optionsRef.current?.onDeletedRemoved?.(removedTitles);
      commit(sanitizeAndDeduplicate([...created, ...listRef.current]));
      showToast(tCurrent('toast.animeBatchAdded', { count: created.length }));
      return created;
    },
    [commit, showToast]
  );

  /* ───── Update by title (assistant) ───── */

  const updateProgress = useCallback(
    (titleQuery: string, episodeNum?: number | null, newStatus?: AnimeStatus | null): AnimeItem | null => {
      const list = listRef.current;
      const idx = findAnimeIndex(list, titleQuery);
      if (idx === -1) return null;
      const updated = applyProgress(list[idx], episodeNum, newStatus);
      const copy = [...list];
      copy[idx] = updated;
      commit(copy);
      showToast(tCurrent('toast.animeProgressUpdated', { name: updated.name }));
      return updated;
    },
    [commit, showToast]
  );

  const updateCategory = useCallback(
    async (titleQuery: string, rawCategory: string): Promise<AnimeItem | null> => {
      const targetCat = parseCategory(rawCategory, 'misc');
      const list = listRef.current;
      const idx = findAnimeIndex(list, titleQuery);
      if (idx !== -1) {
        if (list[idx].category === 'secret') return list[idx];
        const updated = { ...list[idx], category: targetCat };
        const copy = [...list];
        copy[idx] = updated;
        commit(copy);
        showToast(tCurrent('toast.animeMoved', { name: updated.name, category: getLocalizedCategoryLabel(targetCat, getCurrentLanguage()) }));
        return updated;
      }
      return null;
    },
    [commit, showToast]
  );

  const updateCategoryById = useCallback(
    (id: number, rawCategory: AnimeCategory, categorySystem: CategorySystem = 'expanded') => {
      const list = listRef.current;
      const target = list.find(a => a.id === id);
      if (!target || target.category === 'secret') return;
      const nextSlug = normalizeCategorySlug(rawCategory);
      if (!nextSlug) return;
      if (categorySystem === 'legacy') {
        if (!(LEGACY_ASSIGNABLE_CATEGORIES as readonly string[]).includes(nextSlug)) return;
        const effectiveLegacy = normalizeCategorySlug(getEffectiveDisplayCategory(target, 'legacy'));
        if (nextSlug === effectiveLegacy && (!target.legacyCategory || normalizeCategorySlug(target.legacyCategory) === nextSlug)) return;
        const legacyCategory = nextSlug as LegacyAnimeCategory;
        commit(list.map(a => (a.id === id ? { ...a, legacyCategory } : a)));
        showToast(tCurrent('toast.animeMoved', { name: target.name, category: getLocalizedCategoryLabel(legacyCategory, getCurrentLanguage()) }));
        return;
      }
      if (!isAssignableCategory(rawCategory) && nextSlug !== 'misc') return;
      const nextCat = nextSlug as AnimeCategory;
      if (nextCat === normalizeCategorySlug(target.category)) return;
      commit(list.map(a => (a.id === id ? { ...a, category: nextCat } : a)));
      showToast(tCurrent('toast.animeMoved', { name: target.name, category: getLocalizedCategoryLabel(nextCat, getCurrentLanguage()) }));
    },
    [commit, showToast]
  );

  const applyCategoryUpdates = useCallback(
    (
      approvedByAnimeId: Map<number, AnimeCategory>,
      genresByAnimeId?: Map<number, string[]>,
      categorySystem: CategorySystem = 'expanded'
    ): number => {
      const hasCats = Boolean(approvedByAnimeId && approvedByAnimeId.size > 0);
      const hasGenres = Boolean(genresByAnimeId && genresByAnimeId.size > 0);
      if (!hasCats && !hasGenres) return 0;
      const { items, updatedCount, genresUpdatedCount, skippedSecretCount } =
        applyApprovedRecategorizations(listRef.current, approvedByAnimeId, genresByAnimeId, {
          categorySystem,
        });
      const totalChanges = updatedCount + genresUpdatedCount;
      if (totalChanges > 0) {
        commit(items);
        const secretNote = skippedSecretCount > 0 ? tCurrent('toast.recatSecretNote', { count: skippedSecretCount }) : '';
        if (updatedCount > 0 && genresUpdatedCount > 0) {
          showToast(
            tCurrent('toast.recatBoth', { updated: updatedCount, genres: genresUpdatedCount, secret: secretNote })
          );
        } else if (updatedCount > 0) {
          showToast(tCurrent('toast.recatCats', { updated: updatedCount, secret: secretNote }));
        } else {
          showToast(tCurrent('toast.recatGenres', { genres: genresUpdatedCount, secret: secretNote }));
        }
      }
      return totalChanges;
    },
    [commit, showToast]
  );

  const deleteByName = useCallback(
    (titleQuery: string): AnimeItem | null => {
      const list = listRef.current;
      const idx = findAnimeIndex(list, titleQuery);
      if (idx === -1) return null;
      const deleted = list[idx];
      rememberDeleted(deleted);
      optionsRef.current?.onDeletedAdded?.([deleted.name, deleted.nameEn].filter(Boolean));
      commit(list.filter((_, i) => i !== idx));
      showToast(tCurrent('toast.animeDeletedNamed', { name: deleted.name }));
      return deleted;
    },
    [commit, showToast]
  );

  /* ───── Update by ID (cards) ───── */

  const updateById = useCallback(
    (id: number, fn: (a: AnimeItem) => AnimeItem) => {
      commit(listRef.current.map(a => (a.id === id ? fn(a) : a)));
    },
    [commit]
  );

  const updateEpisode = useCallback(
    (id: number, eps: number) => updateById(id, anime => applyProgress(anime, eps)),
    [updateById]
  );

  const updateStatus = useCallback(
    (id: number, status: AnimeStatus) => updateById(id, anime => applyProgress(anime, null, status)),
    [updateById]
  );

  const updateRating = useCallback(
    (id: number, rating: number | null) => {
      updateById(id, a => ({ ...a, rating }));
      showToast(tCurrent('toast.ratingUpdated'));
    },
    [updateById, showToast]
  );

  const deleteAnime = useCallback(
    (id: number) => {
      const target = listRef.current.find(a => a.id === id);
      if (target) {
        rememberDeleted(target);
        optionsRef.current?.onDeletedAdded?.([target.name, target.nameEn].filter(Boolean));
      }
      commit(listRef.current.filter(a => a.id !== id));
      showToast(tCurrent('toast.animeDeleted'));
    },
    [commit, showToast]
  );

  /** Persist AniList release status, seasons, and episode counts while preserving user progress. */
  const applySeasonResult = useCallback(
    (id: number, info: SeasonInfo, parts?: AnimeSeasonProgress[]) => updateById(id, current => {
      const refreshed = applySeasonInfo(current, info);
      if (!parts || parts.length === 0) return refreshed;

      const seasonProgress = reconcileSeasonProgress(refreshed, parts);
      const counted = seasonProgress.filter(part => part.includeInSeriesTotal);
      const watched = counted.reduce((sum, part) => sum + Math.max(0, part.watchedEpisodes), 0);
      const knownTotal = counted.every(part => part.episodes > 0);
      const summedTotal = counted.reduce((sum, part) => sum + Math.max(0, part.episodes), 0);
      const episodes = knownTotal && summedTotal > 0
        ? Math.max(summedTotal, watched)
        : Math.max(refreshed.episodes || 0, summedTotal);
      const releasedCountKnown = counted.length > 0 && counted.every(part => part.releasedEpisodes != null);
      const releasedEpisodes = releasedCountKnown
        ? counted.reduce((sum, part) => sum + Math.max(0, part.releasedEpisodes ?? 0), 0)
        : null;

      return {
        ...refreshed,
        episodes,
        releasedEpisodes,
        watchedEps: counted.length > 0 ? Math.min(episodes || watched, watched) : refreshed.watchedEps,
        seasonProgress,
        episodeAuditAt: new Date().toISOString(),
      };
    }),
    [updateById]
  );

  /** Save manual season progress and aggregate totals from the breakdown rows. */
  const updateSeasonProgress = useCallback(
    (id: number, parts: AnimeSeasonProgress[]) => updateById(id, current => {
      const safeParts = parts.map((part, index) => {
        const episodes = Math.max(0, Math.min(10000, Math.trunc(Number(part.episodes) || 0)));
        const releasedEpisodes = part.releasedEpisodes == null
          ? null
          : Math.max(0, Math.min(episodes || 10000, Math.trunc(Number(part.releasedEpisodes) || 0)));
        const watchedEpisodes = Math.max(0, Math.min(episodes || 10000, Math.trunc(Number(part.watchedEpisodes) || 0)));
        return {
          ...part,
          key: part.key || `manual:${id}:${index}:${Date.now()}`,
          title: part.title.trim() || tCurrent('toast.seasonPartFallback', { num: index + 1 }),
          episodes,
          releasedEpisodes,
          watchedEpisodes,
          episodeMinutes: Number(part.episodeMinutes) >= 1 && Number(part.episodeMinutes) <= 300 ? Math.trunc(Number(part.episodeMinutes)) : null,
          source: part.source || 'Manual',
        };
      });
      const counted = safeParts.filter(part => part.includeInSeriesTotal);
      const watched = counted.reduce((sum, part) => sum + part.watchedEpisodes, 0);
      const summedTotal = counted.reduce((sum, part) => sum + part.episodes, 0);
      const allKnown = counted.length > 0 && counted.every(part => part.episodes > 0);
      const episodes = allKnown ? Math.max(summedTotal, watched) : Math.max(current.episodes || 0, summedTotal);
      const releasedCountKnown = counted.length > 0 && counted.every(part => part.releasedEpisodes != null);
      const releasedEpisodes = releasedCountKnown
        ? counted.reduce((sum, part) => sum + (part.releasedEpisodes ?? 0), 0)
        : null;

      return {
        ...current,
        seasonProgress: safeParts,
        episodes: episodes || current.episodes,
        releasedEpisodes,
        watchedEps: counted.length > 0 ? Math.min(episodes || watched, watched) : current.watchedEps,
        episodeAuditAt: new Date().toISOString(),
      };
    }),
    [updateById]
  );

  /** Merge a JSON backup from another device, preferring imported fields on duplicates. */
  const mergeBackup = useCallback((items: AnimeItem[]): number => {
    const valid = Array.isArray(items) ? items.filter(item =>
      item && typeof item.name === 'string' && typeof item.nameEn === 'string' &&
      Number.isFinite(Number(item.id)) && typeof item.status === 'string' && typeof item.category === 'string'
    ) : [];
    valid.forEach(forgetDeleted);
    const removedTitles = valid.flatMap(it => [it.name, it.nameEn].filter(Boolean));
    if (removedTitles.length > 0) optionsRef.current?.onDeletedRemoved?.(removedTitles);
    const combined = sanitizeAndDeduplicate([...valid, ...listRef.current], INITIAL_ANIME_DATA);
    commit(combined);
    // Keep unrelated deletion markers; otherwise user-deleted seed entries could reappear on next reload.
    markMigrationsDone();
    showToast(tCurrent('toast.backupMerged', { count: valid.length }));
    return valid.length;
  }, [commit, showToast]);

  const resetData = useCallback(() => {
    safeRemove(STORAGE_KEY);
    safeRemove(DELETED_KEY);
    optionsRef.current?.onDeletedCleared?.();
    commit(sanitizeAndDeduplicate(INITIAL_ANIME_DATA, INITIAL_ANIME_DATA));
    showToast(tCurrent('toast.ledgerReset'));
  }, [commit, showToast]);

  const flushNow = useCallback(() => {
    flushPendingSync(false);
  }, [flushPendingSync]);

  return {
    animeList,
    listRef,
    hydrated,
    flushNow,
    toastMessage,
    showToast,
    addAnime,
    addMultipleAnime,
    updateProgress,
    updateCategory,
    updateCategoryById,
    applyCategoryUpdates,
    deleteByName,
    updateEpisode,
    updateStatus,
    updateRating,
    deleteAnime,
    applySeasonResult,
    updateSeasonProgress,
    resetData,
    mergeBackup,
    syncStatus,
    lastSyncedAt,
  };
}
