/**
 * هوك متابعة الكتّاب وأخبارهم مع كاش مزدوج (6 ساعات في localStorage بالمتصفح + 6 ساعات في السيرفر)
 * حتى لا تضيع الأخبار أو يتأثر الأداء عند نوم خادم Render على الخطة المجانية.
 * يتضمن عزلاً صارماً لكل حساب في النسخة العامة لمنع تسرب القائمة بين الحسابات.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AuthorNewsItem, FollowedAuthor, MangaAuthorInfo } from '../types';
import { safeGet, safeRemove, safeSet } from '../lib/storage';
import { decideHydrationAction } from '../lib/syncPolicy';

export const FOLLOWED_AUTHORS_STORAGE_KEY = 'anime_ledger_followed_authors_v1';
export const AUTHOR_NEWS_CACHE_STORAGE_KEY = 'anime_ledger_author_news_cache_v1';
const AUTHOR_UPDATED_AT_KEY = 'anime_dashboard_authors_updated_at_v1';
const AUTHOR_LAST_USER_KEY = 'anime_dashboard_authors_last_user_v1';
const AUTHOR_DIRTY_KEY = 'anime_dashboard_authors_dirty_v1';
const CLIENT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FOCUS_SYNC_THROTTLE_MS = 20_000;

interface BrowserNewsCache {
  signature: string;
  items: AuthorNewsItem[];
  cachedAt: string;
  expiresAt: number;
}

function buildClientAuthorsSignature(authors: FollowedAuthor[]): string {
  return authors
    .map(a => `${a.name_en.trim().toLowerCase()}|${(a.name_jp || '').trim().replace(/\s+/g, '')}`)
    .sort()
    .join(';;');
}

function loadLocalAuthors(): FollowedAuthor[] {
  const raw = safeGet(FOLLOWED_AUTHORS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalAuthors(authors: FollowedAuthor[]): void {
  safeSet(FOLLOWED_AUTHORS_STORAGE_KEY, JSON.stringify(authors));
}

function clearLocalAuthorsCache(): void {
  safeRemove(FOLLOWED_AUTHORS_STORAGE_KEY);
  safeRemove(AUTHOR_NEWS_CACHE_STORAGE_KEY);
  safeRemove(AUTHOR_UPDATED_AT_KEY);
  safeRemove(AUTHOR_DIRTY_KEY);
}

function loadBrowserNewsCache(): BrowserNewsCache | null {
  const raw = safeGet(AUTHOR_NEWS_CACHE_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.signature !== 'string' || !Array.isArray(parsed.items)) return null;
    if (typeof parsed.expiresAt !== 'number' || !Number.isFinite(parsed.expiresAt)) return null;
    return parsed as BrowserNewsCache;
  } catch {
    return null;
  }
}

function saveBrowserNewsCache(
  signature: string,
  items: AuthorNewsItem[],
  cachedAt?: string | null,
  expiresAtIso?: string | null
): BrowserNewsCache {
  const now = Date.now();
  const parsedExpiry = expiresAtIso ? Date.parse(expiresAtIso) : NaN;
  const entry: BrowserNewsCache = {
    signature,
    items,
    cachedAt: cachedAt || new Date(now).toISOString(),
    expiresAt: Number.isFinite(parsedExpiry) && parsedExpiry > now ? parsedExpiry : now + CLIENT_CACHE_TTL_MS,
  };
  safeSet(AUTHOR_NEWS_CACHE_STORAGE_KEY, JSON.stringify(entry));
  return entry;
}

function matchesFollowed(
  existing: FollowedAuthor,
  candidate: Pick<MangaAuthorInfo, 'nameEn' | 'nameJp' | 'anilistStaffId'>
): boolean {
  if (
    candidate.anilistStaffId != null &&
    existing.anilist_staff_id != null &&
    candidate.anilistStaffId === existing.anilist_staff_id
  ) {
    return true;
  }
  if (existing.name_en.trim().toLowerCase() === candidate.nameEn.trim().toLowerCase()) return true;
  const jpA = (existing.name_jp || '').replace(/\s+/g, '');
  const jpB = (candidate.nameJp || '').replace(/\s+/g, '');
  if (jpA && jpB && jpA === jpB) return true;
  return false;
}

export interface UseAuthorNewsOptions {
  authReady?: boolean;
}

export function useAuthorNews(
  authUserId: string | null = null,
  showToast?: (msg: string) => void,
  options: UseAuthorNewsOptions = {}
) {
  const authReady = options.authReady ?? true;
  const [authors, setAuthors] = useState<FollowedAuthor[]>(() => {
    const lastUser = safeGet(AUTHOR_LAST_USER_KEY);
    if (authUserId && lastUser && lastUser !== authUserId) return [];
    return loadLocalAuthors();
  });
  const [hydrated, setHydrated] = useState(false);
  const [newsItems, setNewsItems] = useState<AuthorNewsItem[]>(() => {
    const lastUser = safeGet(AUTHOR_LAST_USER_KEY);
    if (authUserId && lastUser && lastUser !== authUserId) return [];
    const localAuthors = loadLocalAuthors();
    const cache = loadBrowserNewsCache();
    if (
      localAuthors.length > 0 &&
      cache &&
      cache.signature === buildClientAuthorsSignature(localAuthors)
    ) {
      return cache.items;
    }
    return [];
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cachedAt, setCachedAt] = useState<string | null>(() => {
    const lastUser = safeGet(AUTHOR_LAST_USER_KEY);
    if (authUserId && lastUser && lastUser !== authUserId) return null;
    return loadBrowserNewsCache()?.cachedAt ?? null;
  });
  const [fromCache, setFromCache] = useState(false);

  const authorsRef = useRef(authors);
  authorsRef.current = authors;
  const authUserIdRef = useRef(authUserId);
  authUserIdRef.current = authUserId;
  const previousAuthUserIdRef = useRef<string | null>(null);
  const hydratedRef = useRef(false);
  const localDirtyRef = useRef(safeGet(AUTHOR_DIRTY_KEY) === 'true');
  const lastFocusSyncRef = useRef(0);
  const hydrateSeqRef = useRef(0);

  const setDirty = useCallback((dirty: boolean) => {
    localDirtyRef.current = dirty;
    safeSet(AUTHOR_DIRTY_KEY, String(dirty));
  }, []);

  const commitAuthors = useCallback(
    (next: FollowedAuthor[], opts?: { dirty?: boolean; updatedAt?: string | null; markSyncedUser?: boolean }) => {
      authorsRef.current = next;
      setAuthors(next);
      saveLocalAuthors(next);
      if (opts?.updatedAt) safeSet(AUTHOR_UPDATED_AT_KEY, opts.updatedAt);
      if (typeof opts?.dirty === 'boolean') setDirty(opts.dirty);
      if (opts?.markSyncedUser && authUserIdRef.current) {
        safeSet(AUTHOR_LAST_USER_KEY, authUserIdRef.current);
      }
    },
    [setDirty]
  );

  const fetchNews = useCallback(
    async (opts: { forceRefresh?: boolean; authorsOverride?: FollowedAuthor[]; isFocusRefresh?: boolean } = {}) => {
      const seq = ++hydrateSeqRef.current;
      const targetAuthors = opts.authorsOverride ?? authorsRef.current;

      if (!opts.isFocusRefresh) setLoading(true);
      setError(null);
      try {
        const url = opts.forceRefresh ? '/api/author-news?refresh=1' : '/api/author-news';
        const res = await fetch(url);
        if (seq !== hydrateSeqRef.current) return;
        if (res.status === 401) {
          return;
        }
        if (!res.ok) {
          throw new Error('تعذر جلب أخبار الكتّاب من الخادم حالياً.');
        }
        const data = await res.json();
        if (seq !== hydrateSeqRef.current) return;

        if (data?.scope === 'local-only') {
          const localSig = buildClientAuthorsSignature(targetAuthors);
          const localCache = loadBrowserNewsCache();
          if (localCache && localCache.signature === localSig && localCache.expiresAt > Date.now()) {
            setNewsItems(localCache.items);
            setCachedAt(localCache.cachedAt);
            setFromCache(true);
          }
          return;
        }

        const serverAuthors: FollowedAuthor[] = Array.isArray(data?.authors) ? data.authors : [];
        let items: AuthorNewsItem[] = Array.isArray(data?.items) ? data.items : [];
        let serverUpdatedAt: string | null =
          typeof data?.authorsUpdatedAt === 'string' && data.authorsUpdatedAt ? data.authorsUpdatedAt : null;
        const hasAuthorsRecord =
          typeof data?.hasAuthorsRecord === 'boolean' ? data.hasAuthorsRecord : serverAuthors.length > 0;

        const action = decideHydrationAction({
          authUserId: authUserIdRef.current,
          lastSyncedUserId: safeGet(AUTHOR_LAST_USER_KEY),
          serverHasRecord: hasAuthorsRecord,
          serverUpdatedAt,
          localUpdatedAt: safeGet(AUTHOR_UPDATED_AT_KEY),
          localHasContent: targetAuthors.length > 0,
          localDirty: localDirtyRef.current,
        });

        let effectiveAuthors = targetAuthors;
        let effectiveCachedAt: string | null = data?.cachedAt ?? null;
        let effectiveExpiresAt: string | null = data?.expiresAt ?? null;
        let effectiveFromCache = Boolean(data?.fromCache);

        if (action === 'use-server') {
          const prevSig = buildClientAuthorsSignature(targetAuthors);
          const nextSig = buildClientAuthorsSignature(serverAuthors);
          commitAuthors(serverAuthors, {
            dirty: false,
            updatedAt: serverUpdatedAt,
            markSyncedUser: true,
          });
          effectiveAuthors = serverAuthors;
          if (prevSig !== nextSig && serverAuthors.length === 0) {
            safeRemove(AUTHOR_NEWS_CACHE_STORAGE_KEY);
          }
        } else if (action === 'push-local' && !opts.isFocusRefresh) {
          const updatedAt = safeGet(AUTHOR_UPDATED_AT_KEY) || new Date().toISOString();
          const syncRes = await fetch('/api/author-news', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ authors: targetAuthors, replace: true, updatedAt }),
          });
          if (seq !== hydrateSeqRef.current) return;
          if (syncRes.ok) {
            const syncData = await syncRes.json();
            if (seq !== hydrateSeqRef.current) return;
            const syncedAuthors: FollowedAuthor[] = Array.isArray(syncData?.authors)
              ? syncData.authors
              : targetAuthors;
            serverUpdatedAt =
              typeof syncData?.authorsUpdatedAt === 'string' ? syncData.authorsUpdatedAt : updatedAt;
            commitAuthors(syncedAuthors, {
              dirty: false,
              updatedAt: serverUpdatedAt,
              markSyncedUser: true,
            });
            effectiveAuthors = syncedAuthors;
            if (syncedAuthors.length > 0) {
              const refetch = await fetch('/api/author-news?refresh=1');
              if (seq !== hydrateSeqRef.current) return;
              if (refetch.ok) {
                const refData = await refetch.json();
                if (seq !== hydrateSeqRef.current) return;
                items = Array.isArray(refData?.items) ? refData.items : items;
                effectiveCachedAt = refData?.cachedAt ?? effectiveCachedAt;
                effectiveExpiresAt = refData?.expiresAt ?? effectiveExpiresAt;
                effectiveFromCache = Boolean(refData?.fromCache);
              }
            } else {
              items = [];
            }
          }
        } else if (authUserIdRef.current) {
          safeSet(AUTHOR_LAST_USER_KEY, authUserIdRef.current);
        }

        const finalSig = buildClientAuthorsSignature(effectiveAuthors);
        if (effectiveAuthors.length === 0) {
          setNewsItems([]);
          setCachedAt(null);
          setFromCache(false);
          safeRemove(AUTHOR_NEWS_CACHE_STORAGE_KEY);
        } else {
          const existingCache = loadBrowserNewsCache();
          if (
            !opts.forceRefresh &&
            existingCache &&
            existingCache.signature === finalSig &&
            existingCache.expiresAt > Date.now() &&
            items.length === 0
          ) {
            setNewsItems(existingCache.items);
            setCachedAt(existingCache.cachedAt);
            setFromCache(true);
          } else {
            const stored = saveBrowserNewsCache(finalSig, items, effectiveCachedAt, effectiveExpiresAt);
            setNewsItems(stored.items);
            setCachedAt(stored.cachedAt);
            setFromCache(effectiveFromCache);
          }
        }
      } catch (err: any) {
        if (seq === hydrateSeqRef.current && !opts.isFocusRefresh) {
          setError(err?.message || 'تعذر تحديث الأخبار حالياً.');
        }
      } finally {
        if (seq === hydrateSeqRef.current && !opts.isFocusRefresh) {
          setLoading(false);
          hydratedRef.current = true;
          setHydrated(true);
        }
      }
    },
    [commitAuthors]
  );

  useEffect(() => {
    const prevUser = previousAuthUserIdRef.current;
    const lastStoredUser = safeGet(AUTHOR_LAST_USER_KEY);
    const loggedOut = Boolean(prevUser && !authUserId);
    const switchedUser =
      Boolean(authUserId) &&
      ((Boolean(prevUser) && prevUser !== authUserId) ||
        (Boolean(lastStoredUser) && lastStoredUser !== authUserId));

    if (loggedOut || switchedUser) {
      hydrateSeqRef.current++;
      authorsRef.current = [];
      setAuthors([]);
      setNewsItems([]);
      setCachedAt(null);
      setFromCache(false);
      setError(null);
      clearLocalAuthorsCache();
      localDirtyRef.current = false;
      if (loggedOut) {
        safeRemove(AUTHOR_LAST_USER_KEY);
      }
    }
    previousAuthUserIdRef.current = authUserId;

    if (!authReady || !authUserId) {
      hydratedRef.current = false;
      setHydrated(false);
      return;
    }

    hydratedRef.current = false;
    setHydrated(false);
    void fetchNews({ forceRefresh: false });
    return () => {
      hydrateSeqRef.current++;
    };
  }, [authReady, authUserId, fetchNews]);

  useEffect(() => {
    if (!authReady || !authUserId) return;
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      if (!hydratedRef.current || localDirtyRef.current) return;
      const now = Date.now();
      if (now - lastFocusSyncRef.current < FOCUS_SYNC_THROTTLE_MS) return;
      lastFocusSyncRef.current = now;
      void fetchNews({ forceRefresh: false, isFocusRefresh: true });
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [authReady, authUserId, fetchNews]);

  const followAuthor = useCallback(
    async (input: {
      name_en: string;
      name_jp?: string | null;
      anilist_staff_id?: number | null;
      linked_manga_titles?: string[];
    }): Promise<boolean> => {
      const cleanEn = (input.name_en || input.name_jp || '').trim();
      if (!cleanEn || cleanEn.length < 2) {
        showToast?.('يرجى إدخال اسم الكاتب (حرفين على الأقل).');
        return false;
      }
      try {
        const res = await fetch('/api/author-news', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name_en: cleanEn,
            name_jp: input.name_jp?.trim() || null,
            anilist_staff_id: input.anilist_staff_id ?? null,
            linked_manga_titles: input.linked_manga_titles,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || 'تعذر حفظ الكاتب.');
        }
        const nextAuthors: FollowedAuthor[] = Array.isArray(data?.authors) ? data.authors : authorsRef.current;
        const updatedAt = typeof data?.authorsUpdatedAt === 'string' ? data.authorsUpdatedAt : new Date().toISOString();
        commitAuthors(nextAuthors, { dirty: false, updatedAt, markSyncedUser: true });
        showToast?.(`📰 تمت متابعة الكاتب "${cleanEn}"!`);
        void fetchNews({ forceRefresh: true, authorsOverride: nextAuthors });
        return true;
      } catch (err: any) {
        showToast?.(err?.message || 'تعذر إضافة الكاتب.');
        return false;
      }
    },
    [commitAuthors, fetchNews, showToast]
  );

  const followMangaAuthor = useCallback(
    (author: MangaAuthorInfo, mangaTitle: string) => {
      void followAuthor({
        name_en: author.nameEn,
        name_jp: author.nameJp ?? null,
        anilist_staff_id: author.anilistStaffId ?? null,
        linked_manga_titles: [mangaTitle],
      });
    },
    [followAuthor]
  );

  const unfollowAuthor = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/author-news/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || 'تعذر إزالة الكاتب.');
        }
        const nextAuthors: FollowedAuthor[] = Array.isArray(data?.authors)
          ? data.authors
          : authorsRef.current.filter(a => a.id !== id);
        const updatedAt = typeof data?.authorsUpdatedAt === 'string' ? data.authorsUpdatedAt : new Date().toISOString();
        commitAuthors(nextAuthors, { dirty: false, updatedAt, markSyncedUser: true });
        if (nextAuthors.length === 0) {
          setNewsItems([]);
          setCachedAt(null);
          setFromCache(false);
          safeRemove(AUTHOR_NEWS_CACHE_STORAGE_KEY);
        } else {
          const filtered = newsItems
            .map(item => ({
              ...item,
              matchedAuthors: item.matchedAuthors.filter(m => m.id !== id),
            }))
            .filter(item => item.matchedAuthors.length > 0);
          setNewsItems(filtered);
          saveBrowserNewsCache(buildClientAuthorsSignature(nextAuthors), filtered, cachedAt);
        }
        showToast?.('تم إلغاء متابعة الكاتب.');
      } catch (err: any) {
        showToast?.(err?.message || 'تعذر إزالة الكاتب.');
      }
    },
    [cachedAt, commitAuthors, newsItems, showToast]
  );

  const isAuthorFollowed = useCallback(
    (author: Pick<MangaAuthorInfo, 'nameEn' | 'nameJp' | 'anilistStaffId'>) =>
      authors.some(existing => matchesFollowed(existing, author)),
    [authors]
  );

  const mergeAuthorsBackup = useCallback(
    (incoming: FollowedAuthor[]): number => {
      const valid = Array.isArray(incoming)
        ? incoming.filter(a => a && typeof a.name_en === 'string' && a.name_en.trim().length >= 2)
        : [];
      if (valid.length === 0) return 0;
      const merged = [...authorsRef.current];
      for (const a of valid) {
        if (
          !merged.some(existing =>
            matchesFollowed(existing, {
              nameEn: a.name_en,
              nameJp: a.name_jp,
              anilistStaffId: a.anilist_staff_id,
            })
          )
        ) {
          merged.push(a);
        }
      }
      const updatedAt = new Date().toISOString();
      commitAuthors(merged, { dirty: true, updatedAt });
      if (authUserIdRef.current) {
        void fetch('/api/author-news', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ authors: merged, replace: true, updatedAt }),
        })
          .then(async res => {
            if (res.ok) {
              setDirty(false);
              if (authUserIdRef.current) safeSet(AUTHOR_LAST_USER_KEY, authUserIdRef.current);
            }
            await fetchNews({ forceRefresh: true, authorsOverride: merged });
          })
          .catch(() => {});
      }
      return valid.length;
    },
    [commitAuthors, fetchNews, setDirty]
  );

  return {
    authors,
    newsItems,
    hydrated,
    loading,
    error,
    cachedAt,
    fromCache,
    followAuthor,
    followMangaAuthor,
    unfollowAuthor,
    isAuthorFollowed,
    refreshNews: () => fetchNews({ forceRefresh: true }),
    mergeAuthorsBackup,
  };
}
