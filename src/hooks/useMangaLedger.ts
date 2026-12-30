/**
 * حالة سجل المانجا المعزولة تماماً عن سجل الأنمي.
 * تحفظ محلياً في localStorage وتُزامَن مع /api/manga-ledger (مفتاح Supabase المستقل manga_u_<hash>).
 * تتضمن عزلاً صارماً لكل حساب في النسخة العامة حتى لا تتسرب بيانات مستخدم إلى آخر.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnimeStatus, MangaItem, NewManga } from '../types';
import { safeGet, safeRemove, safeSet } from '../lib/storage';
import { normalizeSearchText } from '../lib/animeList';
import { decideHydrationAction } from '../lib/syncPolicy';
import type { SyncStatus } from './useAnimeLedger';

export const MANGA_STORAGE_KEY = 'anime_ledger_manga_v1';
const MANGA_UPDATED_AT_KEY = 'anime_dashboard_manga_updated_at_v1';
const MANGA_LAST_USER_KEY = 'anime_dashboard_manga_last_user_v1';
const MANGA_DIRTY_KEY = 'anime_dashboard_manga_dirty_v1';
const FOCUS_SYNC_THROTTLE_MS = 20_000;

function loadSavedManga(): MangaItem[] {
  const raw = safeGet(MANGA_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalManga(list: MangaItem[]): void {
  safeSet(MANGA_STORAGE_KEY, JSON.stringify(list));
}

function clearLocalMangaCache(): void {
  safeRemove(MANGA_STORAGE_KEY);
  safeRemove(MANGA_UPDATED_AT_KEY);
  safeRemove(MANGA_DIRTY_KEY);
}

function deduplicateManga(items: MangaItem[]): MangaItem[] {
  const seenKeys = new Set<string>();
  const seenIds = new Set<number>();
  const result: MangaItem[] = [];
  let nextAutoId = 1;

  for (const item of items) {
    if (!item || typeof item.name !== 'string') continue;
    const key = item.anilistId
      ? `anilist:${item.anilistId}`
      : item.malId
        ? `mal:${item.malId}`
        : `title:${normalizeSearchText(item.nameEn || item.name)}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    let id = Number(item.id);
    if (!Number.isFinite(id) || id <= 0 || seenIds.has(id)) {
      while (seenIds.has(nextAutoId)) nextAutoId++;
      id = nextAutoId;
    }
    seenIds.add(id);
    if (id >= nextAutoId) nextAutoId = id + 1;
    result.push({ ...item, id });
  }
  return result;
}

export interface UseMangaLedgerOptions {
  authReady?: boolean;
}

export function useMangaLedger(
  authUserId: string | null = null,
  showToast?: (msg: string) => void,
  options: UseMangaLedgerOptions = {}
) {
  const authReady = options.authReady ?? true;
  const [mangaList, setMangaList] = useState<MangaItem[]>(() => {
    const lastUser = safeGet(MANGA_LAST_USER_KEY);
    if (authUserId && lastUser && lastUser !== authUserId) return [];
    return loadSavedManga();
  });
  const [hydrated, setHydrated] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => {
    const lastUser = safeGet(MANGA_LAST_USER_KEY);
    if (authUserId && lastUser && lastUser !== authUserId) return null;
    return safeGet(MANGA_UPDATED_AT_KEY);
  });
  const listRef = useRef(mangaList);
  const authUserIdRef = useRef(authUserId);
  authUserIdRef.current = authUserId;
  const previousAuthUserIdRef = useRef<string | null>(null);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydratedRef = useRef(false);
  const localDirtyRef = useRef(safeGet(MANGA_DIRTY_KEY) === 'true');
  const latestLocalUpdatedAtRef = useRef<string | null>(safeGet(MANGA_UPDATED_AT_KEY));
  const inFlightPushCountRef = useRef(0);
  const lastFocusSyncRef = useRef(0);
  const hydrateSeqRef = useRef(0);

  const setDirty = useCallback((dirty: boolean) => {
    localDirtyRef.current = dirty;
    safeSet(MANGA_DIRTY_KEY, String(dirty));
  }, []);

  const pushMangaToServer = useCallback(
    async (list: MangaItem[], updatedAt: string) => {
      inFlightPushCountRef.current++;
      try {
        const putRes = await fetch('/api/manga-ledger', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({ mangaList: list, updatedAt }),
        }).catch(() => null);
        if (putRes?.status === 401) {
          return false;
        }
        if (putRes?.ok) {
          if (latestLocalUpdatedAtRef.current === updatedAt) {
            setDirty(false);
          }
          if (authUserIdRef.current) safeSet(MANGA_LAST_USER_KEY, authUserIdRef.current);
          setSyncStatus('saved');
          setLastSyncedAt(updatedAt);
          return true;
        }
        setSyncStatus('offline');
        return false;
      } finally {
        inFlightPushCountRef.current = Math.max(0, inFlightPushCountRef.current - 1);
      }
    },
    [setDirty]
  );

  const hydrateFromServer = useCallback(
    async (opts: { isFocusRefresh?: boolean } = {}) => {
      const seq = ++hydrateSeqRef.current;
      try {
        const res = await fetch('/api/manga-ledger');
        if (seq !== hydrateSeqRef.current) return;
        if (res.status === 401) {
          return;
        }
        if (!res.ok) {
          if (!opts.isFocusRefresh) setSyncStatus('offline');
          return;
        }
        const data = await res.json();
        if (seq !== hydrateSeqRef.current) return;

        if (data?.scope === 'local-only') {
          setSyncStatus('saved');
          return;
        }

        const serverList: MangaItem[] | null = Array.isArray(data?.mangaList) ? data.mangaList : null;
        const serverUpdatedAt = typeof data?.updatedAt === 'string' && data.updatedAt ? data.updatedAt : null;
        const serverHasRecord = Boolean(serverList && (serverUpdatedAt || serverList.length > 0));
        const localRaw = safeGet(MANGA_UPDATED_AT_KEY);

        const action = decideHydrationAction({
          authUserId: authUserIdRef.current,
          lastSyncedUserId: safeGet(MANGA_LAST_USER_KEY),
          serverHasRecord,
          serverUpdatedAt,
          localUpdatedAt: localRaw,
          localHasContent: listRef.current.length > 0,
          localDirty: localDirtyRef.current,
        });

        if (action === 'use-server' && serverList) {
          const normalized = deduplicateManga(serverList);
          listRef.current = normalized;
          saveLocalManga(normalized);
          setMangaList(normalized);
          setDirty(false);
          if (serverUpdatedAt) {
            latestLocalUpdatedAtRef.current = serverUpdatedAt;
            safeSet(MANGA_UPDATED_AT_KEY, serverUpdatedAt);
            setLastSyncedAt(serverUpdatedAt);
          }
          if (authUserIdRef.current) safeSet(MANGA_LAST_USER_KEY, authUserIdRef.current);
          setSyncStatus('saved');
        } else if (action === 'push-local' && !opts.isFocusRefresh) {
          const updatedAt = localRaw || new Date().toISOString();
          latestLocalUpdatedAtRef.current = updatedAt;
          safeSet(MANGA_UPDATED_AT_KEY, updatedAt);
          await pushMangaToServer(listRef.current, updatedAt);
        } else {
          if (authUserIdRef.current) safeSet(MANGA_LAST_USER_KEY, authUserIdRef.current);
          setSyncStatus('saved');
        }
      } catch {
        if (seq === hydrateSeqRef.current && !opts.isFocusRefresh) setSyncStatus('offline');
      } finally {
        if (seq === hydrateSeqRef.current && !opts.isFocusRefresh) {
          hydratedRef.current = true;
          setHydrated(true);
        }
      }
    },
    [pushMangaToServer, setDirty]
  );

  useEffect(() => {
    const prevUser = previousAuthUserIdRef.current;
    const lastStoredUser = safeGet(MANGA_LAST_USER_KEY);
    const loggedOut = Boolean(prevUser && !authUserId);
    const switchedUser =
      Boolean(authUserId) &&
      ((Boolean(prevUser) && prevUser !== authUserId) ||
        (Boolean(lastStoredUser) && lastStoredUser !== authUserId));

    if (loggedOut || switchedUser) {
      hydrateSeqRef.current++;
      if (syncTimer.current) {
        clearTimeout(syncTimer.current);
        syncTimer.current = null;
      }
      listRef.current = [];
      setMangaList([]);
      clearLocalMangaCache();
      localDirtyRef.current = false;
      latestLocalUpdatedAtRef.current = null;
      setLastSyncedAt(null);
      if (loggedOut) {
        safeRemove(MANGA_LAST_USER_KEY);
      }
    }
    previousAuthUserIdRef.current = authUserId;

    if (!authReady || !authUserId) {
      hydratedRef.current = false;
      setHydrated(false);
      if (!authUserId) setSyncStatus('idle');
      return;
    }

    hydratedRef.current = false;
    setHydrated(false);
    void hydrateFromServer();
    return () => {
      hydrateSeqRef.current++;
      if (syncTimer.current) {
        clearTimeout(syncTimer.current);
        syncTimer.current = null;
      }
    };
  }, [authReady, authUserId, hydrateFromServer]);

  useEffect(() => {
    const flushPending = () => {
      if (!hydratedRef.current || !authUserIdRef.current) return;
      if (syncTimer.current === null && !localDirtyRef.current) return;
      if (syncTimer.current) {
        clearTimeout(syncTimer.current);
        syncTimer.current = null;
      }
      const updatedAt = latestLocalUpdatedAtRef.current || new Date().toISOString();
      latestLocalUpdatedAtRef.current = updatedAt;
      void pushMangaToServer(listRef.current, updatedAt);
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushPending();
    };
    window.addEventListener('pagehide', flushPending);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', flushPending);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [pushMangaToServer]);

  useEffect(() => {
    if (!authReady || !authUserId) return;
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      if (
        !hydratedRef.current ||
        localDirtyRef.current ||
        inFlightPushCountRef.current > 0 ||
        syncTimer.current !== null
      ) {
        return;
      }
      const now = Date.now();
      if (now - lastFocusSyncRef.current < FOCUS_SYNC_THROTTLE_MS) return;
      lastFocusSyncRef.current = now;
      void hydrateFromServer({ isFocusRefresh: true });
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [authReady, authUserId, hydrateFromServer]);

  const commit = useCallback(
    (next: MangaItem[]) => {
      hydrateSeqRef.current++;
      listRef.current = next;
      saveLocalManga(next);
      setMangaList(next);
      const updatedAt = new Date().toISOString();
      latestLocalUpdatedAtRef.current = updatedAt;
      safeSet(MANGA_UPDATED_AT_KEY, updatedAt);
      setDirty(true);
      if (!hydratedRef.current || !authUserIdRef.current) return;
      setSyncStatus('saving');
      if (syncTimer.current) clearTimeout(syncTimer.current);
      syncTimer.current = setTimeout(() => {
        syncTimer.current = null;
        void pushMangaToServer(listRef.current, updatedAt);
      }, 500);
    },
    [pushMangaToServer, setDirty]
  );

  const nextId = () => Math.max(0, ...listRef.current.map(m => m.id || 0)) + 1;

  const addManga = useCallback(
    (manga: NewManga): MangaItem | null => {
      const normTitle = normalizeSearchText(manga.nameEn || manga.name);
      const exists = listRef.current.some(m =>
        (manga.anilistId != null && m.anilistId === manga.anilistId) ||
        (manga.malId != null && m.malId === manga.malId) ||
        (normTitle && [m.nameEn, m.name].some(n => normalizeSearchText(n) === normTitle))
      );
      if (exists) {
        showToast?.('هذه المانجا موجودة بالفعل في قائمتك؛ لم تتم إضافة نسخة مكررة.');
        return null;
      }
      const created: MangaItem = {
        ...manga,
        id: nextId(),
        rating: manga.rating ?? null,
      };
      commit(deduplicateManga([created, ...listRef.current]));
      showToast?.(`📖 تمت إضافة مانجا "${created.name}" بنجاح!`);
      return created;
    },
    [commit, showToast]
  );

  const updateById = useCallback(
    (id: number, fn: (m: MangaItem) => MangaItem) => {
      commit(listRef.current.map(m => (m.id === id ? fn(m) : m)));
    },
    [commit]
  );

  const updateChapter = useCallback(
    (id: number, chapter: number) =>
      updateById(id, current => {
        const safeChapter = Math.max(0, Math.trunc(Number(chapter) || 0));
        const total = Math.max(0, Number(current.chapters) || 0);
        const readChapters = total > 0 ? Math.min(total, safeChapter) : safeChapter;
        let status: AnimeStatus = current.status;
        if (total > 0 && readChapters >= total) status = 'done';
        else if (readChapters > 0 && (status === 'watchlater' || status === 'upcoming')) status = 'watching';
        else if (readChapters > 0 && status === 'done' && total > 0 && readChapters < total) status = 'watching';
        return {
          ...current,
          readChapters,
          status,
          chapterStopped:
            status === 'done' && total > 0 && readChapters >= total
              ? null
              : readChapters > 0
                ? `متوقف عند الفصل ${readChapters}`
                : null,
        };
      }),
    [updateById]
  );

  const updateStatus = useCallback(
    (id: number, status: AnimeStatus) =>
      updateById(id, current => {
        const total = Math.max(0, Number(current.chapters) || 0);
        const readChapters = status === 'done' && total > 0 ? total : current.readChapters;
        return {
          ...current,
          status,
          readChapters,
          chapterStopped:
            status === 'done'
              ? null
              : readChapters > 0
                ? `متوقف عند الفصل ${readChapters}`
                : current.chapterStopped,
        };
      }),
    [updateById]
  );

  const updateRating = useCallback(
    (id: number, rating: number | null) => {
      updateById(id, m => ({ ...m, rating }));
      showToast?.(rating == null ? 'تم مسح التقييم الشخصي للمانجا.' : '★ تم حفظ التقييم الشخصي للمانجا!');
    },
    [updateById, showToast]
  );

  const deleteManga = useCallback(
    (id: number) => {
      commit(listRef.current.filter(m => m.id !== id));
      showToast?.('🗑 تم حذف المانجا من السجل.');
    },
    [commit, showToast]
  );

  const mergeMangaBackup = useCallback(
    (items: MangaItem[]): number => {
      const valid = Array.isArray(items)
        ? items.filter(
            item =>
              item &&
              typeof item.name === 'string' &&
              item.name.trim().length > 0 &&
              typeof item.nameEn === 'string' &&
              typeof item.status === 'string' &&
              typeof item.category === 'string'
          )
        : [];
      commit(deduplicateManga([...valid, ...listRef.current]));
      return valid.length;
    },
    [commit]
  );

  return {
    mangaList,
    hydrated,
    addManga,
    updateChapter,
    updateStatus,
    updateRating,
    deleteManga,
    mergeMangaBackup,
    syncStatus,
    lastSyncedAt,
  };
}
