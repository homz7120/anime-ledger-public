import React, { useRef, useState } from 'react';
import { Cloud, Download, FileUp, HardDrive, Loader2, WifiOff } from 'lucide-react';
import type { AnimeItem, FollowedAuthor, MangaItem, UserSyncState } from '../types';
import type { SyncStatus } from '../hooks/useAnimeLedger';
import { tCurrent, useI18n } from '../lib/i18n';

interface Props {
  animeList: AnimeItem[];
  onImport: (items: AnimeItem[]) => number;
  mangaList?: MangaItem[];
  onImportManga?: (items: MangaItem[]) => number;
  followedAuthors?: FollowedAuthor[];
  onImportAuthors?: (items: FollowedAuthor[]) => number;
  userState?: UserSyncState;
  onImportUserState?: (partial: Partial<UserSyncState>) => void;
  syncStatus?: SyncStatus;
  lastSyncedAt?: string | null;
}

function validateBackup(data: unknown): AnimeItem[] {
  const rawList = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { animeList?: unknown }).animeList)
      ? (data as { animeList: unknown[] }).animeList
      : null;
  if (!rawList) throw new Error(tCurrent('backup.importInvalidList'));

  return rawList.filter((item): item is AnimeItem => {
    if (!item || typeof item !== 'object') return false;
    const candidate = item as Record<string, unknown>;
    return (
      typeof candidate.name === 'string' &&
      candidate.name.trim().length > 0 &&
      typeof candidate.nameEn === 'string' &&
      Number.isFinite(Number(candidate.id)) &&
      typeof candidate.status === 'string' &&
      typeof candidate.category === 'string' &&
      Number.isFinite(Number(candidate.episodes)) &&
      Number.isFinite(Number(candidate.watchedEps))
    );
  });
}

function validateMangaBackup(data: unknown): MangaItem[] {
  const rawList =
    data && typeof data === 'object' && Array.isArray((data as { mangaList?: unknown }).mangaList)
      ? (data as { mangaList: unknown[] }).mangaList
      : [];
  return rawList.filter((item): item is MangaItem => {
    if (!item || typeof item !== 'object') return false;
    const candidate = item as Record<string, unknown>;
    return (
      typeof candidate.name === 'string' &&
      candidate.name.trim().length > 0 &&
      typeof candidate.nameEn === 'string' &&
      typeof candidate.status === 'string' &&
      typeof candidate.category === 'string'
    );
  });
}

function validateAuthorsBackup(data: unknown): FollowedAuthor[] {
  const rawList =
    data && typeof data === 'object' && Array.isArray((data as { followedAuthors?: unknown }).followedAuthors)
      ? (data as { followedAuthors: unknown[] }).followedAuthors
      : [];
  return rawList.filter((item): item is FollowedAuthor => {
    if (!item || typeof item !== 'object') return false;
    const candidate = item as Record<string, unknown>;
    return typeof candidate.name_en === 'string' && candidate.name_en.trim().length >= 2;
  });
}

function validateUserStateBackup(data: unknown): Partial<UserSyncState> | null {
  if (!data || typeof data !== 'object') return null;
  const root = data as Record<string, unknown>;
  const raw = root.userState && typeof root.userState === 'object' && !Array.isArray(root.userState)
    ? root.userState as Record<string, unknown>
    : null;
  if (!raw) return null;

  const out: Partial<UserSyncState> = {};
  if (Array.isArray(raw.deletedTitles)) {
    out.deletedTitles = raw.deletedTitles.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 2000);
  }
  if (Array.isArray(raw.pinnedAnimeIds)) {
    out.pinnedAnimeIds = raw.pinnedAnimeIds.map(Number).filter(n => Number.isFinite(n) && n > 0).slice(0, 1000);
  }
  if (Array.isArray(raw.pinnedMangaIds)) {
    out.pinnedMangaIds = raw.pinnedMangaIds.map(Number).filter(n => Number.isFinite(n) && n > 0).slice(0, 1000);
  }
  if (raw.stremioIgnored && typeof raw.stremioIgnored === 'object' && !Array.isArray(raw.stremioIgnored)) {
    const ig = raw.stremioIgnored as Record<string, unknown>;
    out.stremioIgnored = {
      newAnilistIds: Array.isArray(ig.newAnilistIds) ? ig.newAnilistIds.map(Number).filter(Boolean).slice(0, 1000) : [],
      newStremioIds: Array.isArray(ig.newStremioIds) ? ig.newStremioIds.map(String).filter(Boolean).slice(0, 1000) : [],
      updatesByAnimeId:
        ig.updatesByAnimeId && typeof ig.updatesByAnimeId === 'object' && !Array.isArray(ig.updatesByAnimeId)
          ? (ig.updatesByAnimeId as Record<string, number>)
          : {},
    };
  }
  if (raw.stremioManualLinks && typeof raw.stremioManualLinks === 'object' && !Array.isArray(raw.stremioManualLinks)) {
    out.stremioManualLinks = raw.stremioManualLinks as UserSyncState['stremioManualLinks'];
  }
  if (raw.preferences && typeof raw.preferences === 'object' && !Array.isArray(raw.preferences)) {
    const prefs = raw.preferences as Record<string, unknown>;
    const cleanPrefs: NonNullable<UserSyncState['preferences']> = {};
    if (prefs.activeSection === 'anime' || prefs.activeSection === 'manga' || prefs.activeSection === 'authors') cleanPrefs.activeSection = prefs.activeSection;
    if (prefs.viewMode === 'cards' || prefs.viewMode === 'compact') cleanPrefs.viewMode = prefs.viewMode;
    if (prefs.sortBy === 'default' || prefs.sortBy === 'rating' || prefs.sortBy === 'episodes' || prefs.sortBy === 'name') cleanPrefs.sortBy = prefs.sortBy;
    if (prefs.mangaViewMode === 'cards' || prefs.mangaViewMode === 'compact') cleanPrefs.mangaViewMode = prefs.mangaViewMode;
    if (prefs.mangaSortBy === 'default' || prefs.mangaSortBy === 'rating' || prefs.mangaSortBy === 'chapters' || prefs.mangaSortBy === 'name') cleanPrefs.mangaSortBy = prefs.mangaSortBy;
    if (typeof prefs.trackingCollapsed === 'boolean') cleanPrefs.trackingCollapsed = prefs.trackingCollapsed;
    if (prefs.aiProvider === 'local' || prefs.aiProvider === 'gemini') cleanPrefs.aiProvider = prefs.aiProvider;
    if (typeof prefs.notificationsWanted === 'boolean') cleanPrefs.notificationsWanted = prefs.notificationsWanted;
    out.preferences = cleanPrefs;
  }
  return out;
}

export const BackupSyncSection: React.FC<Props> = ({
  animeList,
  onImport,
  mangaList,
  onImportManga,
  followedAuthors,
  onImportAuthors,
  userState,
  onImportUserState,
  syncStatus = 'idle',
  lastSyncedAt,
}) => {
  const { t, fmtNum, fmtTime } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const exportBackup = () => {
    const backup: Record<string, unknown> = {
      app: 'anime-dashboard',
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      animeList,
    };
    if (Array.isArray(mangaList)) {
      backup.mangaList = mangaList;
    }
    if (Array.isArray(followedAuthors)) {
      backup.followedAuthors = followedAuthors;
    }
    if (userState) {
      backup.userState = {
        deletedTitles: userState.deletedTitles,
        pinnedAnimeIds: userState.pinnedAnimeIds,
        pinnedMangaIds: userState.pinnedMangaIds,
        stremioIgnored: userState.stremioIgnored,
        stremioManualLinks: userState.stremioManualLinks,
        preferences: userState.preferences,
      };
    }
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `anime-ledger-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage(t('backup.exportDone'));
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setIsImporting(true);
    setMessage(null);
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const items = validateBackup(parsed);
      const mangaItems = onImportManga ? validateMangaBackup(parsed) : [];
      const authorItems = onImportAuthors ? validateAuthorsBackup(parsed) : [];
      const importedUserState = onImportUserState ? validateUserStateBackup(parsed) : null;
      if (items.length === 0 && mangaItems.length === 0 && authorItems.length === 0 && !importedUserState) {
        throw new Error(t('backup.importEmpty'));
      }
      const count = items.length > 0 ? onImport(items) : 0;
      const mangaCount = mangaItems.length > 0 && onImportManga ? onImportManga(mangaItems) : 0;
      const authorsCount = authorItems.length > 0 && onImportAuthors ? onImportAuthors(authorItems) : 0;
      if (importedUserState && onImportUserState) {
        onImportUserState(importedUserState);
      }
      setMessage(
        t('backup.importMerged', {
          anime: fmtNum(count),
          manga: mangaCount > 0 ? t('backup.importMergedManga', { count: fmtNum(mangaCount) }) : '',
          authors: authorsCount > 0 ? t('backup.importMergedAuthors', { count: fmtNum(authorsCount) }) : '',
          state: importedUserState ? t('backup.importMergedState') : '',
        })
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('backup.importReadError'));
    } finally {
      setIsImporting(false);
    }
  };

  const statusMeta =
    syncStatus === 'saved'
      ? {
          icon: <Cloud className="h-3.5 w-3.5" style={{ color: 'var(--app-success-text)' }} />,
          text: lastSyncedAt
            ? t('backup.syncSavedPublicTime', { time: fmtTime(lastSyncedAt) })
            : t('backup.syncSavedPublic'),
          style: {
            backgroundColor: 'var(--app-success-soft)',
            borderColor: 'var(--app-success-border)',
            color: 'var(--app-success-text)',
          },
        }
      : syncStatus === 'saving'
        ? {
            icon: <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--app-warning-text)' }} />,
            text: t('backup.syncSaving'),
            style: {
              backgroundColor: 'var(--app-warning-soft)',
              borderColor: 'var(--app-warning-border)',
              color: 'var(--app-warning-text)',
            },
          }
        : {
            icon: <WifiOff className="h-3.5 w-3.5 text-[var(--app-text-muted)]" />,
            text: t('backup.syncOfflinePublic'),
            style: {
              backgroundColor: 'var(--app-surface-elevated)',
              borderColor: 'var(--app-border)',
              color: 'var(--app-text-muted)',
            },
          };

  return (
    <section className="app-container pb-6">
      <div className="app-panel rounded-2xl border p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--app-text)] sm:text-base">
                <HardDrive className="h-4 w-4" style={{ color: 'var(--app-success-text)' }} />
                <span>{t('backup.titlePublic')}</span>
              </h2>
              <span
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                style={statusMeta.style}
              >
                {statusMeta.icon}
                {statusMeta.text}
              </span>
            </div>
            <p className="mt-1 text-[11px] sm:text-xs leading-relaxed text-[var(--app-text-muted)]">
              {t('backup.descPublic')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={exportBackup}
              className="touch-btn app-success-btn inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> {t('backup.exportBtn')}
            </button>
            <button
              onClick={() => inputRef.current?.click()}
              disabled={isImporting}
              className="touch-btn app-success-soft-btn inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <FileUp className="h-3.5 w-3.5" /> {isImporting ? t('backup.importingBtn') : t('backup.importBtn')}
            </button>
            <input ref={inputRef} type="file" accept="application/json,.json" onChange={handleFile} className="hidden" />
          </div>
        </div>
        {message && (
          <p className="app-inset mt-3 rounded-lg border px-3 py-2 text-[11px] text-[var(--app-text)]" role="status">
            {message}
          </p>
        )}
      </div>
    </section>
  );
};
