import { useCallback, useEffect, useState } from 'react';
import { AnimeItem } from '../types';
import { safeGet, safeSet } from '../lib/storage';
import { tCurrent } from '../lib/i18n';

const ENABLED_KEY = 'anime_dashboard_release_notifications_v1';
const NOTIFIED_KEY = 'anime_dashboard_notified_releases_v1';
const RELEASE_GRACE_SECONDS = 15 * 60;

function readNotified(): Set<string> {
  try {
    const parsed = JSON.parse(safeGet(NOTIFIED_KEY) || '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function useReleaseNotifications(animeList: AnimeItem[], notify: (message: string) => void) {
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [enabled, setEnabled] = useState(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    return safeGet(ENABLED_KEY) === 'true' && Notification.permission === 'granted';
  });

  const enable = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      notify(tCurrent('toast.notifUnsupported'));
      return;
    }
    try {
      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (permission !== 'granted') {
        safeSet(ENABLED_KEY, 'false');
        setEnabled(false);
        notify(tCurrent('toast.notifDenied'));
        return;
      }
      safeSet(ENABLED_KEY, 'true');
      setEnabled(true);
      notify(tCurrent('toast.notifEnabled'));
    } catch {
      notify(tCurrent('toast.notifEnableErr'));
    }
  }, [notify]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;

    const checkReleases = () => {
      const now = Math.floor(Date.now() / 1000);
      const notified = readNotified();
      let changed = false;
      for (const anime of animeList) {
        if (anime.status === 'watchlater' || anime.category === 'watchlater' || anime.category === 'secret') continue;
        const info = anime.seasonInfo;
        if (info?.kind !== 'airing' || !info.nextAiringAt || !info.nextEpisode) continue;
        const elapsed = now - info.nextAiringAt;
        if (elapsed < 0 || elapsed > RELEASE_GRACE_SECONDS) continue;
        const key = `${anime.id}:${info.nextEpisode}:${info.nextAiringAt}`;
        if (notified.has(key)) continue;
        try {
          new Notification(tCurrent('toast.notifNewEpTitle', { name: anime.name }), {
            body: tCurrent('toast.notifNewEpBody', { ep: info.nextEpisode }),
            icon: anime.imageUrl || undefined,
            tag: key,
          });
          notified.add(key);
          changed = true;
        } catch {
          // OS/browser may suppress page notifications even when permission is granted.
        }
      }
      if (changed) safeSet(NOTIFIED_KEY, JSON.stringify([...notified].slice(-200)));
    };

    checkReleases();
    const timer = window.setInterval(checkReleases, 60_000);
    return () => window.clearInterval(timer);
  }, [animeList, enabled]);

  return { enabled, supported, enable };
}
