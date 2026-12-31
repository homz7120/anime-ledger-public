/**
 * هوك مزامنة حالة المستخدم غير السرية عبر جميع الأجهزة (المثبّتات، المحذوفات، تجاهل/ربط Stremio، والتفضيلات).
 * يتزامن بأمان مع /api/user-state (مفتاح Supabase المعزول state_u_<hash>).
 * لا يُخزّن إطلاقاً أي أسرار مثل Stremio authKey أو مفاتيح Gemini API.
 * يتضمن عزلاً صارماً لكل حساب في النسخة العامة لمنع تسرب الحالة بين الحسابات.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  StremioIgnoredStore,
  StremioManualLink,
  UserPreferences,
  UserSyncState,
} from '../types';
import { DELETED_KEY, SEASON_CHECK_KEY, safeGet, safeRemove, safeSet } from '../lib/storage';
import { decideHydrationAction } from '../lib/syncPolicy';
import type { SyncStatus } from './useAnimeLedger';

export const USER_STATE_STORAGE_KEY = 'anime_dashboard_user_state_v1';
const USER_STATE_DIRTY_KEY = 'anime_dashboard_user_state_dirty_v1';
const USER_STATE_LAST_USER_KEY = 'anime_dashboard_user_state_last_user_v1';

const LEGACY_STREMIO_IGNORED_KEY = 'stremio_ignored_items_v1';
const LEGACY_STREMIO_FP_KEY = 'stremio_dismissed_diff_fp_v1';
const LEGACY_COLLAPSED_KEY = 'anime_dashboard_combined_tracking_collapsed_v1';
const LEGACY_AI_PROVIDER_KEY = 'anime-dashboard-ai-provider-v1';
const LEGACY_NOTIFICATIONS_KEY = 'anime_dashboard_release_notifications_v1';

const FOCUS_SYNC_THROTTLE_MS = 20_000;

function emptyIgnored(): StremioIgnoredStore {
  return { newAnilistIds: [], newStremioIds: [], updatesByAnimeId: {} };
}

function sanitizeIdArray(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const item of raw) {
    const n = Math.trunc(Number(item));
    if (Number.isFinite(n) && n > 0 && n < 10_000_000) {
      seen.add(n);
      if (seen.size >= 2000) break;
    }
  }
  return Array.from(seen);
}

export const DEFAULT_MULTI_CATEGORY_ENABLED = true;

export function resolveMultiCategoryEnabled(preferences?: UserPreferences | null): boolean {
  return preferences?.multiCategoryEnabled !== false;
}

function normalizePreferences(raw?: UserPreferences | null): UserPreferences {
  const base = raw && typeof raw === 'object' ? { ...raw } : {};
  return {
    ...base,
    multiCategoryEnabled: resolveMultiCategoryEnabled(base),
  };
}

function emptyUserState(): UserSyncState {
  return {
    schemaVersion: 1,
    deletedTitles: [],
    pinnedAnimeIds: [],
    pinnedMangaIds: [],
    stremioIgnored: emptyIgnored(),
    stremioDismissedFingerprint: null,
    stremioManualLinks: {},
    contentFilterAllowlist: [],
    contentFilterBlocklist: [],
    lastSeasonCheckAt: null,
    preferences: normalizePreferences(),
    updatedAt: '',
  };
}

function parseJsonSafe<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function hasAnyContent(state: UserSyncState): boolean {
  return (
    state.deletedTitles.length > 0 ||
    state.pinnedAnimeIds.length > 0 ||
    state.pinnedMangaIds.length > 0 ||
    state.stremioIgnored.newAnilistIds.length > 0 ||
    state.stremioIgnored.newStremioIds.length > 0 ||
    Object.keys(state.stremioIgnored.updatesByAnimeId).length > 0 ||
    Boolean(state.stremioDismissedFingerprint) ||
    Object.keys(state.stremioManualLinks).length > 0 ||
    state.contentFilterAllowlist.length > 0 ||
    state.contentFilterBlocklist.length > 0 ||
    Boolean(state.lastSeasonCheckAt) ||
    Object.entries(state.preferences).some(
      ([key, value]) =>
        value !== undefined &&
        !(key === 'multiCategoryEnabled' && value === DEFAULT_MULTI_CATEGORY_ENABLED)
    )
  );
}

function clearLocalUserStateCache(): void {
  safeRemove(USER_STATE_STORAGE_KEY);
  safeRemove(USER_STATE_DIRTY_KEY);
}

function loadLegacyInitialState(): UserSyncState {
  const saved = parseJsonSafe<Partial<UserSyncState>>(safeGet(USER_STATE_STORAGE_KEY));
  if (saved && typeof saved === 'object') {
    const blocklist = sanitizeIdArray(saved.contentFilterBlocklist);
    const blockSet = new Set(blocklist);
    const allowlist = sanitizeIdArray(saved.contentFilterAllowlist).filter(id => !blockSet.has(id));
    return {
      schemaVersion: 1,
      deletedTitles: Array.isArray(saved.deletedTitles) ? saved.deletedTitles : [],
      pinnedAnimeIds: Array.isArray(saved.pinnedAnimeIds) ? saved.pinnedAnimeIds : [],
      pinnedMangaIds: Array.isArray(saved.pinnedMangaIds) ? saved.pinnedMangaIds : [],
      stremioIgnored: {
        newAnilistIds: Array.isArray(saved.stremioIgnored?.newAnilistIds) ? saved.stremioIgnored!.newAnilistIds : [],
        newStremioIds: Array.isArray(saved.stremioIgnored?.newStremioIds) ? saved.stremioIgnored!.newStremioIds : [],
        updatesByAnimeId:
          saved.stremioIgnored?.updatesByAnimeId && typeof saved.stremioIgnored.updatesByAnimeId === 'object'
            ? saved.stremioIgnored.updatesByAnimeId
            : {},
      },
      stremioDismissedFingerprint:
        typeof saved.stremioDismissedFingerprint === 'string' ? saved.stremioDismissedFingerprint : null,
      stremioManualLinks:
        saved.stremioManualLinks && typeof saved.stremioManualLinks === 'object' ? saved.stremioManualLinks : {},
      contentFilterAllowlist: allowlist,
      contentFilterBlocklist: blocklist,
      lastSeasonCheckAt: typeof saved.lastSeasonCheckAt === 'string' ? saved.lastSeasonCheckAt : null,
      preferences: normalizePreferences(saved.preferences),
      updatedAt: typeof saved.updatedAt === 'string' ? saved.updatedAt : '',
    };
  }

  const deleted = parseJsonSafe<string[]>(safeGet(DELETED_KEY)) || [];
  const ignored = parseJsonSafe<Partial<StremioIgnoredStore>>(safeGet(LEGACY_STREMIO_IGNORED_KEY));
  const dismissedFp = safeGet(LEGACY_STREMIO_FP_KEY);
  const lastSeasonCheckAt = safeGet(SEASON_CHECK_KEY);
  const collapsedRaw = safeGet(LEGACY_COLLAPSED_KEY);
  const aiProviderRaw = safeGet(LEGACY_AI_PROVIDER_KEY);
  const notifRaw = safeGet(LEGACY_NOTIFICATIONS_KEY);

  const preferences: UserPreferences = {};
  if (collapsedRaw === 'true' || collapsedRaw === 'false') {
    preferences.trackingCollapsed = collapsedRaw === 'true';
  }
  if (aiProviderRaw === 'local' || aiProviderRaw === 'gemini') {
    preferences.aiProvider = aiProviderRaw;
  }
  if (notifRaw === 'true' || notifRaw === 'false') {
    preferences.notificationsWanted = notifRaw === 'true';
  }

  const migrated: UserSyncState = {
    ...emptyUserState(),
    deletedTitles: Array.isArray(deleted) ? deleted.filter(x => typeof x === 'string') : [],
    stremioIgnored: {
      newAnilistIds: Array.isArray(ignored?.newAnilistIds) ? ignored!.newAnilistIds : [],
      newStremioIds: Array.isArray(ignored?.newStremioIds) ? ignored!.newStremioIds : [],
      updatesByAnimeId:
        ignored?.updatesByAnimeId && typeof ignored.updatesByAnimeId === 'object' ? ignored.updatesByAnimeId : {},
    },
    stremioDismissedFingerprint: dismissedFp || null,
    contentFilterAllowlist: [],
    contentFilterBlocklist: [],
    lastSeasonCheckAt: lastSeasonCheckAt || null,
    preferences: normalizePreferences(preferences),
    updatedAt: '',
  };
  return migrated;
}

/** مزامنة الحالة للخلف مع المفاتيح القديمة في localStorage لضمان عمل كل المساعدات الحالية */
function mirrorStateToLegacyKeys(state: UserSyncState): void {
  safeSet(USER_STATE_STORAGE_KEY, JSON.stringify(state));
  safeSet(DELETED_KEY, JSON.stringify(state.deletedTitles));
  safeSet(LEGACY_STREMIO_IGNORED_KEY, JSON.stringify(state.stremioIgnored));
  if (state.stremioDismissedFingerprint) {
    safeSet(LEGACY_STREMIO_FP_KEY, state.stremioDismissedFingerprint);
  } else {
    safeRemove(LEGACY_STREMIO_FP_KEY);
  }
  if (state.lastSeasonCheckAt) {
    safeSet(SEASON_CHECK_KEY, state.lastSeasonCheckAt);
  }
  if (typeof state.preferences.trackingCollapsed === 'boolean') {
    safeSet(LEGACY_COLLAPSED_KEY, String(state.preferences.trackingCollapsed));
  }
  if (state.preferences.aiProvider) {
    safeSet(LEGACY_AI_PROVIDER_KEY, state.preferences.aiProvider);
  }
  if (typeof state.preferences.notificationsWanted === 'boolean') {
    safeSet(LEGACY_NOTIFICATIONS_KEY, String(state.preferences.notificationsWanted));
  }
}

export function useUserSyncState(authUserId: string | null = null, authReady = true) {
  const [initialState] = useState<UserSyncState>(() => {
    const lastUser = safeGet(USER_STATE_LAST_USER_KEY);
    if (authUserId && lastUser && lastUser !== authUserId) return emptyUserState();
    return loadLegacyInitialState();
  });
  const [state, setState] = useState<UserSyncState>(initialState);
  const [hydrated, setHydrated] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(initialState.updatedAt || null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const authUserIdRef = useRef(authUserId);
  authUserIdRef.current = authUserId;
  const previousAuthUserIdRef = useRef<string | null>(null);
  const hydratedRef = useRef(false);
  const localDirtyRef = useRef(safeGet(USER_STATE_DIRTY_KEY) === 'true');
  const latestLocalUpdatedAtRef = useRef<string | null>(initialState.updatedAt || null);
  const inFlightPushCountRef = useRef(0);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFocusSyncRef = useRef(0);
  const hydrateSeqRef = useRef(0);

  const setDirty = (dirty: boolean) => {
    localDirtyRef.current = dirty;
    safeSet(USER_STATE_DIRTY_KEY, String(dirty));
  };

  const pushStateToServer = useCallback(async (nextState: UserSyncState, updatedAt: string) => {
    inFlightPushCountRef.current++;
    try {
      const res = await fetch('/api/user-state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({ state: nextState, updatedAt }),
      }).catch(() => null);
      if (res?.status === 401) {
        return false;
      }
      if (res?.ok) {
        if (latestLocalUpdatedAtRef.current === updatedAt) {
          setDirty(false);
        }
        if (authUserIdRef.current) safeSet(USER_STATE_LAST_USER_KEY, authUserIdRef.current);
        setSyncStatus('saved');
        setLastSyncedAt(updatedAt);
        return true;
      }
      setSyncStatus('offline');
      return false;
    } finally {
      inFlightPushCountRef.current = Math.max(0, inFlightPushCountRef.current - 1);
    }
  }, []);

  const commit = useCallback(
    (updater: (prev: UserSyncState) => UserSyncState, opts?: { immediate?: boolean }) => {
      const prev = stateRef.current;
      const updated = updater(prev);
      if (updated === prev) return;
      hydrateSeqRef.current++;
      const updatedAt = new Date().toISOString();
      const next = { ...updated, schemaVersion: 1 as const, updatedAt };
      stateRef.current = next;
      latestLocalUpdatedAtRef.current = updatedAt;
      setState(next);
      mirrorStateToLegacyKeys(next);
      setDirty(true);

      if (!hydratedRef.current || !authUserIdRef.current) return;
      setSyncStatus('saving');
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (opts?.immediate) {
        void pushStateToServer(next, updatedAt);
        return;
      }
      syncTimerRef.current = setTimeout(() => {
        syncTimerRef.current = null;
        void pushStateToServer(stateRef.current, stateRef.current.updatedAt);
      }, 450);
    },
    [pushStateToServer]
  );

  const flushNow = useCallback(async (): Promise<boolean> => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    if (!hydratedRef.current || !authUserIdRef.current) return false;
    const updatedAt = latestLocalUpdatedAtRef.current || stateRef.current.updatedAt || new Date().toISOString();
    latestLocalUpdatedAtRef.current = updatedAt;
    return pushStateToServer(stateRef.current, updatedAt);
  }, [pushStateToServer]);

  const hydrateFromServer = useCallback(
    async (options: { isFocusRefresh?: boolean } = {}) => {
      const seq = ++hydrateSeqRef.current;
      try {
        const res = await fetch('/api/user-state');
        if (seq !== hydrateSeqRef.current) return;
        if (res.status === 401) {
          return;
        }
        if (!res.ok) {
          if (!options.isFocusRefresh) setSyncStatus('offline');
          return;
        }
        const data = await res.json();
        if (seq !== hydrateSeqRef.current) return;
        if (data?.scope === 'local-only') {
          setSyncStatus('saved');
          return;
        }

        const serverState: UserSyncState | null =
          data?.state && typeof data.state === 'object' ? (data.state as UserSyncState) : null;
        const serverUpdatedAt: string | null =
          typeof data?.updatedAt === 'string' && data.updatedAt ? data.updatedAt : null;

        const action = decideHydrationAction({
          authUserId: authUserIdRef.current,
          lastSyncedUserId: safeGet(USER_STATE_LAST_USER_KEY),
          serverHasRecord: Boolean(serverState),
          serverUpdatedAt,
          localUpdatedAt: stateRef.current.updatedAt || null,
          localHasContent: hasAnyContent(stateRef.current),
          localDirty: localDirtyRef.current,
        });

        if (action === 'use-server' && serverState) {
          const serverBlock = sanitizeIdArray(serverState.contentFilterBlocklist);
          const serverBlockSet = new Set(serverBlock);
          const serverAllow = sanitizeIdArray(serverState.contentFilterAllowlist).filter(
            id => !serverBlockSet.has(id)
          );
          const normalized: UserSyncState = {
            ...emptyUserState(),
            ...serverState,
            stremioIgnored: {
              ...emptyIgnored(),
              ...(serverState.stremioIgnored || {}),
            },
            stremioManualLinks: serverState.stremioManualLinks || {},
            contentFilterAllowlist: serverAllow,
            contentFilterBlocklist: serverBlock,
            preferences: normalizePreferences(serverState.preferences),
            updatedAt: serverUpdatedAt || serverState.updatedAt || new Date().toISOString(),
          };
          stateRef.current = normalized;
          latestLocalUpdatedAtRef.current = normalized.updatedAt;
          setState(normalized);
          mirrorStateToLegacyKeys(normalized);
          setDirty(false);
          if (authUserIdRef.current) safeSet(USER_STATE_LAST_USER_KEY, authUserIdRef.current);
          setLastSyncedAt(normalized.updatedAt);
          setSyncStatus('saved');
        } else if (action === 'push-local' && !options.isFocusRefresh) {
          const ts = stateRef.current.updatedAt || new Date().toISOString();
          const nextLocal = { ...stateRef.current, updatedAt: ts };
          stateRef.current = nextLocal;
          latestLocalUpdatedAtRef.current = ts;
          setState(nextLocal);
          mirrorStateToLegacyKeys(nextLocal);
          await pushStateToServer(nextLocal, ts);
        } else {
          if (authUserIdRef.current) safeSet(USER_STATE_LAST_USER_KEY, authUserIdRef.current);
          setSyncStatus('saved');
        }
      } catch {
        if (seq === hydrateSeqRef.current && !options.isFocusRefresh) setSyncStatus('offline');
      } finally {
        if (seq === hydrateSeqRef.current && !options.isFocusRefresh) {
          hydratedRef.current = true;
          setHydrated(true);
        }
      }
    },
    [pushStateToServer]
  );

  useEffect(() => {
    const prevUser = previousAuthUserIdRef.current;
    const lastStoredUser = safeGet(USER_STATE_LAST_USER_KEY);
    const loggedOut = Boolean(prevUser && !authUserId);
    const switchedUser =
      Boolean(authUserId) &&
      ((Boolean(prevUser) && prevUser !== authUserId) ||
        (Boolean(lastStoredUser) && lastStoredUser !== authUserId));

    if (loggedOut || switchedUser) {
      hydrateSeqRef.current++;
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      const empty = emptyUserState();
      stateRef.current = empty;
      setState(empty);
      clearLocalUserStateCache();
      localDirtyRef.current = false;
      latestLocalUpdatedAtRef.current = null;
      setLastSyncedAt(null);
      if (loggedOut) {
        safeRemove(USER_STATE_LAST_USER_KEY);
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
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [authReady, authUserId, hydrateFromServer]);

  useEffect(() => {
    const flushPending = () => {
      if (!hydratedRef.current || !authUserIdRef.current) return;
      if (syncTimerRef.current === null && !localDirtyRef.current) return;
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      const updatedAt = latestLocalUpdatedAtRef.current || stateRef.current.updatedAt || new Date().toISOString();
      latestLocalUpdatedAtRef.current = updatedAt;
      void pushStateToServer(stateRef.current, updatedAt);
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
  }, [pushStateToServer]);

  useEffect(() => {
    if (!authReady || !authUserId) return;
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      if (
        !hydratedRef.current ||
        localDirtyRef.current ||
        inFlightPushCountRef.current > 0 ||
        syncTimerRef.current !== null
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

  const togglePinAnime = useCallback(
    (id: number) =>
      commit(prev => {
        const exists = prev.pinnedAnimeIds.includes(id);
        return {
          ...prev,
          pinnedAnimeIds: exists
            ? prev.pinnedAnimeIds.filter(x => x !== id)
            : [id, ...prev.pinnedAnimeIds],
        };
      }),
    [commit]
  );

  const remapPinnedAnimeIds = useCallback(
    (merges: Array<{ fromId: number; intoId: number }>) => {
      if (!merges.length) return;
      const map = new Map<number, number>();
      for (const m of merges) {
        if (m.fromId !== m.intoId) map.set(m.fromId, m.intoId);
      }
      if (map.size === 0) return;
      commit(prev => {
        let changed = false;
        const mapped = prev.pinnedAnimeIds.map(id => {
          const target = map.get(id);
          if (target != null && target !== id) {
            changed = true;
            return target;
          }
          return id;
        });
        if (!changed) return prev;
        return {
          ...prev,
          pinnedAnimeIds: Array.from(new Set(mapped)),
        };
      });
    },
    [commit]
  );

  const togglePinManga = useCallback(
    (id: number) =>
      commit(prev => {
        const exists = prev.pinnedMangaIds.includes(id);
        return {
          ...prev,
          pinnedMangaIds: exists
            ? prev.pinnedMangaIds.filter(x => x !== id)
            : [id, ...prev.pinnedMangaIds],
        };
      }),
    [commit]
  );

  const addDeletedTitles = useCallback(
    (titles: string[]) => {
      const normalized = titles.map(t => t.toLowerCase().trim()).filter(Boolean);
      if (!normalized.length) return;
      commit(prev => {
        const next = new Set(prev.deletedTitles);
        let changed = false;
        for (const t of normalized) {
          if (!next.has(t)) {
            next.add(t);
            changed = true;
          }
        }
        return changed ? { ...prev, deletedTitles: Array.from(next) } : prev;
      });
    },
    [commit]
  );

  const removeDeletedTitles = useCallback(
    (titles: string[]) => {
      const targets = new Set(titles.map(t => t.toLowerCase().trim()).filter(Boolean));
      if (!targets.size) return;
      commit(prev => {
        const next = prev.deletedTitles.filter(t => !targets.has(t));
        return next.length === prev.deletedTitles.length ? prev : { ...prev, deletedTitles: next };
      });
    },
    [commit]
  );

  const clearDeletedTitles = useCallback(
    () => commit(prev => (prev.deletedTitles.length === 0 ? prev : { ...prev, deletedTitles: [] })),
    [commit]
  );

  const updateStremioIgnored = useCallback(
    (updater: (prev: StremioIgnoredStore) => StremioIgnoredStore) =>
      commit(prev => ({ ...prev, stremioIgnored: updater(prev.stremioIgnored) }), { immediate: true }),
    [commit]
  );

  const resetStremioIgnored = useCallback(
    () => commit(prev => ({ ...prev, stremioIgnored: emptyIgnored() }), { immediate: true }),
    [commit]
  );

  const setStremioDismissedFingerprint = useCallback(
    (fp: string | null) =>
      commit(
        prev =>
          prev.stremioDismissedFingerprint === fp ? prev : { ...prev, stremioDismissedFingerprint: fp },
        { immediate: true }
      ),
    [commit]
  );

  const setStremioManualLink = useCallback(
    (stremioId: string, link: StremioManualLink) => {
      const key = stremioId.trim().toLowerCase();
      if (!key) return;
      commit(
        prev => ({
          ...prev,
          stremioManualLinks: {
            ...prev.stremioManualLinks,
            [key]: { ...link, updatedAt: new Date().toISOString() },
          },
        }),
        { immediate: true }
      );
    },
    [commit]
  );

  const removeStremioManualLink = useCallback(
    (stremioId: string) => {
      const key = stremioId.trim().toLowerCase();
      commit(
        prev => {
          if (!(key in prev.stremioManualLinks)) return prev;
          const copy = { ...prev.stremioManualLinks };
          delete copy[key];
          return { ...prev, stremioManualLinks: copy };
        },
        { immediate: true }
      );
    },
    [commit]
  );

  const setLastSeasonCheckAt = useCallback(
    (iso: string | null) =>
      commit(prev => (prev.lastSeasonCheckAt === iso ? prev : { ...prev, lastSeasonCheckAt: iso })),
    [commit]
  );

  const updatePreferences = useCallback(
    (patch: Partial<UserPreferences>) =>
      commit(prev => ({ ...prev, preferences: { ...prev.preferences, ...patch } })),
    [commit]
  );

  const allowContentFilterAnilistId = useCallback(
    (anilistId: number) => {
      const id = Math.trunc(Number(anilistId));
      if (!Number.isFinite(id) || id <= 0 || id >= 10_000_000) return;
      commit(
        prev => {
          const nextBlock = prev.contentFilterBlocklist.filter(x => x !== id);
          const nextAllow = prev.contentFilterAllowlist.includes(id)
            ? prev.contentFilterAllowlist
            : [...prev.contentFilterAllowlist, id];
          if (
            nextBlock.length === prev.contentFilterBlocklist.length &&
            nextAllow === prev.contentFilterAllowlist
          ) {
            return prev;
          }
          return {
            ...prev,
            contentFilterAllowlist: nextAllow,
            contentFilterBlocklist: nextBlock,
          };
        },
        { immediate: true }
      );
    },
    [commit]
  );

  const blockContentFilterAnilistId = useCallback(
    (anilistId: number) => {
      const id = Math.trunc(Number(anilistId));
      if (!Number.isFinite(id) || id <= 0 || id >= 10_000_000) return;
      commit(
        prev => {
          const nextAllow = prev.contentFilterAllowlist.filter(x => x !== id);
          const nextBlock = prev.contentFilterBlocklist.includes(id)
            ? prev.contentFilterBlocklist
            : [...prev.contentFilterBlocklist, id];
          if (
            nextAllow.length === prev.contentFilterAllowlist.length &&
            nextBlock === prev.contentFilterBlocklist
          ) {
            return prev;
          }
          return {
            ...prev,
            contentFilterAllowlist: nextAllow,
            contentFilterBlocklist: nextBlock,
          };
        },
        { immediate: true }
      );
    },
    [commit]
  );

  const mergeImportedState = useCallback(
    (partial: Partial<UserSyncState>) => {
      if (!partial || typeof partial !== 'object') return;
      commit(prev => {
        const mergedBlock = Array.from(
          new Set([
            ...prev.contentFilterBlocklist,
            ...sanitizeIdArray(partial.contentFilterBlocklist),
          ])
        );
        const blockSet = new Set(mergedBlock);
        const mergedAllow = Array.from(
          new Set([
            ...prev.contentFilterAllowlist,
            ...sanitizeIdArray(partial.contentFilterAllowlist),
          ])
        ).filter(id => !blockSet.has(id));
        return {
          ...prev,
          deletedTitles: Array.from(
            new Set([...prev.deletedTitles, ...(Array.isArray(partial.deletedTitles) ? partial.deletedTitles : [])])
          ),
          pinnedAnimeIds: Array.from(
            new Set([...prev.pinnedAnimeIds, ...(Array.isArray(partial.pinnedAnimeIds) ? partial.pinnedAnimeIds : [])])
          ),
          pinnedMangaIds: Array.from(
            new Set([...prev.pinnedMangaIds, ...(Array.isArray(partial.pinnedMangaIds) ? partial.pinnedMangaIds : [])])
          ),
          stremioIgnored: {
            newAnilistIds: Array.from(
              new Set([
                ...prev.stremioIgnored.newAnilistIds,
                ...(partial.stremioIgnored?.newAnilistIds || []),
              ])
            ),
            newStremioIds: Array.from(
              new Set([
                ...prev.stremioIgnored.newStremioIds,
                ...(partial.stremioIgnored?.newStremioIds || []),
              ])
            ),
            updatesByAnimeId: {
              ...prev.stremioIgnored.updatesByAnimeId,
              ...(partial.stremioIgnored?.updatesByAnimeId || {}),
            },
          },
          stremioManualLinks: {
            ...prev.stremioManualLinks,
            ...(partial.stremioManualLinks || {}),
          },
          contentFilterAllowlist: mergedAllow,
          contentFilterBlocklist: mergedBlock,
          preferences: normalizePreferences({
            ...prev.preferences,
            ...(partial.preferences || {}),
          }),
        };
      });
    },
    [commit]
  );

  return {
    state,
    stateRef,
    hydrated,
    syncStatus,
    lastSyncedAt,
    flushNow,
    refreshFromServer: () => hydrateFromServer({ isFocusRefresh: true }),
    togglePinAnime,
    remapPinnedAnimeIds,
    togglePinManga,
    addDeletedTitles,
    removeDeletedTitles,
    clearDeletedTitles,
    updateStremioIgnored,
    resetStremioIgnored,
    setStremioDismissedFingerprint,
    setStremioManualLink,
    removeStremioManualLink,
    allowContentFilterAnilistId,
    blockContentFilterAnilistId,
    setLastSeasonCheckAt,
    updatePreferences,
    mergeImportedState,
  };
}
