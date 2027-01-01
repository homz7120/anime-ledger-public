/** Runs AniList season checks for all titles or a single title with progress, cancel, and stale auto-refresh. */
import { MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import { AnimeItem, AnimeSeasonProgress, SeasonInfo } from '../types';
import { checkSeasons, SeasonCheckTarget } from '../services/anilist';
import { SEASON_CHECK_KEY, safeGet, safeSet } from '../lib/storage';
import { tCurrent } from '../lib/i18n';

const AUTO_CHECK_AFTER_MS = 3 * 24 * 60 * 60 * 1000;
const AUTO_CHECK_DELAY_MS = 1500;

export interface SeasonCheckProgress {
  running: boolean;
  done: number;
  total: number;
  /** Single title currently being checked (from card button) */
  singleId: number | null;
  startedAt: number | null;
  error: string | null;
}

/** Checkable titles: everything except secret entries */
export const isCheckable = (a: AnimeItem) => a.category !== 'secret' && !!(a.nameEn || a.name);

/** Priority targets for quick check: watching, upcoming, or unchecked titles */
export const isQuickCheckTarget = (a: AnimeItem) =>
  isCheckable(a) && (
    a.status === 'watching' ||
    a.status === 'partial' ||
    a.status === 'upcoming' ||
    a.seasonInfo?.kind === 'airing' ||
    a.seasonInfo?.kind === 'upcoming' ||
    a.seasonInfo?.kind === 'announced' ||
    !a.seasonInfo
  );

export const toTarget = (a: AnimeItem): SeasonCheckTarget => ({
  key: a.id,
  title: a.nameEn || a.name,
  anilistId: a.anilistId ?? null,
  malId: a.malId ?? null,
});

export function useSeasonChecker(
  listRef: MutableRefObject<AnimeItem[]>,
  applyResult: (id: number, info: SeasonInfo, parts?: AnimeSeasonProgress[]) => void,
  notify: (msg: string) => void,
  syncedLastCheckedAt?: string | null,
  onCheckedAtChange?: (iso: string) => void
) {
  const [progress, setProgress] = useState<SeasonCheckProgress>({
    running: false,
    done: 0,
    total: 0,
    singleId: null,
    startedAt: null,
    error: null,
  });
  const [localLastCheckedAt, setLocalLastCheckedAt] = useState<string | null>(() => safeGet(SEASON_CHECK_KEY));
  const lastCheckedAt = syncedLastCheckedAt || localLastCheckedAt;
  const controllerRef = useRef<AbortController | null>(null);

  const run = useCallback(
    async (items: AnimeItem[], opts: { silent?: boolean; singleId?: number; markTimestamp?: boolean } = {}) => {
      if (controllerRef.current) return; // Another check is already running
      const targets = items.filter(isCheckable).map(toTarget);
      if (targets.length === 0) {
        if (!opts.silent) notify(tCurrent('toast.seasonNoQuickTargets'));
        return;
      }

      const controller = new AbortController();
      controllerRef.current = controller;
      setProgress({
        running: true,
        done: 0,
        total: targets.length,
        singleId: opts.singleId ?? null,
        startedAt: Date.now(),
        error: null,
      });

      let newsCount = 0;
      try {
        await checkSeasons(targets, {
          signal: controller.signal,
          onResult: ({ key, info, parts }) => {
            if (['airing', 'upcoming', 'announced'].includes(info.kind)) newsCount++;
            applyResult(key, info, parts);
          },
          onProgress: (done, total) => setProgress(p => ({ ...p, done, total })),
        });
        if (!controller.signal.aborted && opts.singleId === undefined) {
          if (opts.markTimestamp !== false) {
            const now = new Date().toISOString();
            safeSet(SEASON_CHECK_KEY, now);
            setLocalLastCheckedAt(now);
            onCheckedAtChange?.(now);
          }
          if (!opts.silent || newsCount > 0) {
            notify(tCurrent('toast.seasonCheckDone', { total: targets.length, news: newsCount }));
          }
        }
        setProgress(p => ({ ...p, running: false, singleId: null, startedAt: null }));
      } catch (err: any) {
        setProgress(p => ({ ...p, running: false, singleId: null, startedAt: null, error: err?.message || tCurrent('toast.seasonCheckErr') }));
        if (!opts.silent) notify(tCurrent('toast.seasonCheckFail'));
      } finally {
        controllerRef.current = null;
      }
    },
    [applyResult, notify]
  );

  const checkAll = useCallback(() => run(listRef.current), [run, listRef]);

  const checkQuick = useCallback(
    () => run(listRef.current.filter(isQuickCheckTarget), { markTimestamp: false }),
    [run, listRef]
  );

  const checkOne = useCallback(
    (id: number) => {
      const item = listRef.current.find(a => a.id === id);
      if (item) run([item], { singleId: id });
    },
    [run, listRef]
  );

  const checkIds = useCallback(
    (ids: number[], opts: { silent?: boolean } = {}) => {
      const idsToCheck = new Set(ids);
      run(listRef.current.filter(item => idsToCheck.has(item.id)), {
        silent: opts.silent,
        markTimestamp: false,
      });
    },
    [run, listRef]
  );

  const cancel = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setProgress(p => ({ ...p, running: false, singleId: null, startedAt: null }));
  }, []);

  // Auto-check in background on load when cached check is stale
  useEffect(() => {
    const last = lastCheckedAt ? Date.parse(lastCheckedAt) : 0;
    if (Date.now() - last < AUTO_CHECK_AFTER_MS) return;
    const t = setTimeout(() => run(listRef.current, { silent: true }), AUTO_CHECK_DELAY_MS);
    return () => clearTimeout(t);
    // Runs once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => controllerRef.current?.abort(), []);

  return { progress, lastCheckedAt, checkAll, checkQuick, checkOne, checkIds, cancel };
}
