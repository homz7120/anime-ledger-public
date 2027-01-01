import React, { useMemo } from 'react';
import { AnimeItem, AppSectionTab } from '../types';
import { Sparkles, RefreshCw, Plus, Download, Film, BookOpen, Newspaper, Tv, Languages, Settings } from 'lucide-react';
import type { GoogleAuthState } from '../hooks/useGoogleAuth';
import { GoogleAccountButton } from './GoogleAccountButton';
import { useI18n } from '../lib/i18n';
import type { SettingsTabId } from './SettingsModal';

interface HeaderProps {
  animeList: AnimeItem[];
  onOpenAddModal: () => void;
  onResetData: () => void;
  googleAuth?: GoogleAuthState;
  activeSection?: AppSectionTab;
  onSelectSection?: (tab: AppSectionTab) => void;
  mangaCount?: number;
  authorsCount?: number;
  stremioPendingCount?: number;
  onOpenStremioSync?: () => void;
  onOpenAddMangaModal?: () => void;
  onOpenSettings?: (tab?: SettingsTabId) => void;
}

export const Header: React.FC<HeaderProps> = ({
  animeList,
  onOpenAddModal,
  onResetData,
  googleAuth,
  activeSection,
  onSelectSection,
  mangaCount = 0,
  authorsCount = 0,
  stremioPendingCount = 0,
  onOpenStremioSync,
  onOpenAddMangaModal,
  onOpenSettings,
}) => {
  const { t, locale, toggleLanguage, fmtNum } = useI18n();

  const stats = useMemo(() => {
    const total = animeList.length;
    let done = 0;
    let watching = 0;
    let paused = 0;
    let later = 0;
    let upcoming = 0;
    for (const a of animeList) {
      if (a.status === 'done') done += 1;
      else if (a.status === 'watching') watching += 1;
      else if (a.status === 'paused' || a.status === 'partial') paused += 1;
      else if (a.status === 'watchlater') later += 1;
      else if (a.status === 'upcoming') upcoming += 1;
    }
    const activeTotal = total - later;
    const percent = activeTotal > 0 ? Math.round((done / activeTotal) * 100) : 0;
    return { total, done, watching, paused, later, upcoming, percent };
  }, [animeList]);

  const currentDateStr = useMemo(
    () =>
      new Date().toLocaleDateString(locale, {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    [locale]
  );

  const isMangaTab = activeSection === 'manga';
  const showAnimeHero = !activeSection || activeSection === 'anime';
  const handlePrimaryAdd = () => {
    if (isMangaTab && onOpenAddMangaModal) {
      onOpenAddMangaModal();
    } else {
      onOpenAddModal();
    }
  };

  return (
    <>
      {/* Part A: Slim Sticky Top Navbar */}
      <header className="app-header sticky top-0 z-40 h-14 sm:h-[60px] backdrop-blur-md border-b transition-colors">
        <div className="app-container h-full flex items-center justify-between gap-2">
          {/* Start: Brand */}
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <div
              className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border shrink-0"
              style={{
                backgroundColor: 'var(--app-accent-soft)',
                borderColor: 'var(--app-accent-border)',
                color: 'var(--app-accent-text)',
              }}
            >
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm sm:text-base font-bold tracking-tight text-[var(--app-text)] truncate">
                {t('app.brand')}
              </span>
              <span
                className="hidden lg:inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-mono"
                style={{
                  backgroundColor: 'var(--app-accent-soft)',
                  borderColor: 'var(--app-accent-border)',
                  color: 'var(--app-accent-text)',
                }}
              >
                {t('app.version')}
              </span>
            </div>
          </div>

          {/* Center: Desktop Section Switcher */}
          {onSelectSection && (
            <nav
              aria-label={t('nav.sections')}
              className="hidden md:flex items-center gap-1 rounded-xl border p-1 shrink-0 app-panel"
            >
              <button
                type="button"
                onClick={() => onSelectSection('anime')}
                aria-current={activeSection === 'anime' ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeSection === 'anime'
                    ? 'app-accent-btn shadow-sm'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-surface-elevated)]'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                <span>{t('nav.anime')}</span>
                <span className="rounded-full bg-black/20 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                  {fmtNum(stats.total)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onSelectSection('manga')}
                aria-current={activeSection === 'manga' ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeSection === 'manga'
                    ? 'app-accent-btn shadow-sm'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-surface-elevated)]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>{t('nav.manga')}</span>
                <span className="rounded-full bg-black/20 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                  {fmtNum(mangaCount)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onSelectSection('authors')}
                aria-current={activeSection === 'authors' ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeSection === 'authors'
                    ? 'app-accent-btn shadow-sm'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-surface-elevated)]'
                }`}
              >
                <Newspaper className="h-3.5 w-3.5" />
                <span>{t('nav.authors')}</span>
                <span className="rounded-full bg-black/20 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                  {fmtNum(authorsCount)}
                </span>
              </button>
            </nav>
          )}

          {/* End: Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onOpenStremioSync && (
              <button
                type="button"
                onClick={onOpenStremioSync}
                title={t('nav.stremioSync')}
                aria-label={t('nav.stremioSync')}
                className="relative hidden md:inline-flex xl:hidden items-center justify-center rounded-lg border p-2 transition cursor-pointer touch-btn"
                style={{
                  backgroundColor: 'var(--app-info-soft)',
                  borderColor: 'var(--app-info-border)',
                  color: 'var(--app-info-text)',
                }}
              >
                <Tv className="w-4 h-4" />
                {stremioPendingCount > 0 && (
                  <span
                    className="absolute -top-1 -end-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold text-white tabular-nums"
                    style={{ backgroundColor: 'var(--app-success)' }}
                  >
                    {fmtNum(stremioPendingCount)}
                  </span>
                )}
              </button>
            )}

            {/* Instant Language Toggle (AR / EN) */}
            <button
              type="button"
              onClick={toggleLanguage}
              title={t('app.switchLangLabel')}
              aria-label={t('app.switchLangLabel')}
              className="touch-btn app-secondary-btn inline-flex items-center justify-center gap-1 px-2 py-1.5 sm:py-2 border rounded-lg text-[11px] font-bold transition-all active:scale-95 cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--app-info-text)' }} />
              <span className="font-mono uppercase">{t('app.langSwitchBadge')}</span>
            </button>

            {/* Settings Hub Trigger */}
            {onOpenSettings && (
              <button
                type="button"
                onClick={() => onOpenSettings('general')}
                title={t('app.openSettings')}
                aria-label={t('app.openSettings')}
                className="touch-btn app-secondary-btn inline-flex items-center justify-center p-2 border rounded-lg transition-all active:scale-95 cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}

            {googleAuth && <GoogleAccountButton auth={googleAuth} />}
            <button
              type="button"
              onClick={() => {
                import('../utils/exportHtml').then(m => m.exportOfflineHTML(animeList));
              }}
              title={t('nav.exportOfflineTitle')}
              aria-label={t('nav.exportOffline')}
              className="touch-btn app-secondary-btn inline-flex items-center justify-center gap-1.5 px-2.5 xl:px-3 py-1.5 sm:py-2 border rounded-lg text-xs font-medium transition-all active:scale-95 cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" style={{ color: 'var(--app-accent-text)' }} />
              <span className="hidden xl:inline">{t('nav.exportOffline')}</span>
            </button>
            <button
              type="button"
              onClick={handlePrimaryAdd}
              title={isMangaTab ? t('nav.addMangaFull') : t('nav.addAnimeFull')}
              aria-label={isMangaTab ? t('nav.addMangaFull') : t('nav.addAnimeFull')}
              className="touch-btn app-accent-btn inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 border rounded-lg text-xs font-semibold transition-all shadow-sm active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{isMangaTab ? t('nav.addManga') : t('nav.addAnime')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(t('nav.resetConfirm'))) {
                  onResetData();
                }
              }}
              title={t('nav.resetData')}
              aria-label={t('nav.resetData')}
              className="touch-btn app-secondary-btn hidden sm:inline-flex items-center justify-center p-2 border rounded-lg text-xs text-[var(--app-text-muted)] transition-all active:scale-95 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Part B: Non-Sticky Anime Hero & KPI Overview */}
      {showAnimeHero && (
        <section className="app-container pt-4 sm:pt-5 pb-2">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-[var(--app-text)]">
                {t('app.heroTitle')}
              </h1>
              <p className="text-xs sm:text-sm text-[var(--app-text-muted)] mt-1">
                {t('app.heroSubtitle')} • {currentDateStr}
              </p>
            </div>
            <div className="text-xs sm:text-sm font-medium flex items-center gap-2 shrink-0">
              <span className="text-[var(--app-text-muted)]">{t('app.globalCompletion')}</span>
              <span
                className="font-mono font-bold text-sm sm:text-base tabular-nums"
                dir="ltr"
                style={{ color: 'var(--app-status-done)' }}
              >
                {fmtNum(stats.percent)}%
              </span>
            </div>
          </div>

          {/* Global Progress Bar */}
          <div className="mt-3">
            <div className="h-2.5 rounded-full overflow-hidden border p-0.5 app-inset">
              <div
                className="h-full rounded-full transition-all duration-700 ease-out"
                style={{
                  width: `${stats.percent}%`,
                  background: 'linear-gradient(90deg, var(--app-status-done), var(--app-accent))',
                }}
              />
            </div>
          </div>

          {/* Statistics Grid */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 sm:gap-3 mt-4">
            <div className="app-panel border rounded-xl p-2.5 text-center">
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-[var(--app-text)]">{fmtNum(stats.total)}</div>
              <div className="text-[11px] text-[var(--app-text-muted)] mt-0.5">{t('kpi.total')}</div>
            </div>
            <div className="app-panel border rounded-xl p-2.5 text-center">
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums" style={{ color: 'var(--app-status-done)' }}>{fmtNum(stats.done)}</div>
              <div className="text-[11px] text-[var(--app-text-muted)] mt-0.5">{t('kpi.done')}</div>
            </div>
            <div className="app-panel border rounded-xl p-2.5 text-center">
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums" style={{ color: 'var(--app-status-watching)' }}>{fmtNum(stats.watching)}</div>
              <div className="text-[11px] text-[var(--app-text-muted)] mt-0.5">{t('kpi.watching')}</div>
            </div>
            <div className="app-panel border rounded-xl p-2.5 text-center">
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums" style={{ color: 'var(--app-status-paused)' }}>{fmtNum(stats.paused)}</div>
              <div className="text-[11px] text-[var(--app-text-muted)] mt-0.5">{t('kpi.paused')}</div>
            </div>
            <div className="app-panel border rounded-xl p-2.5 text-center">
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums" style={{ color: 'var(--app-status-later)' }}>{fmtNum(stats.later)}</div>
              <div className="text-[11px] text-[var(--app-text-muted)] mt-0.5">{t('kpi.later')}</div>
            </div>
            <div className="app-panel border rounded-xl p-2.5 text-center">
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums" style={{ color: 'var(--app-status-upcoming)' }}>{fmtNum(stats.upcoming)}</div>
              <div className="text-[11px] text-[var(--app-text-muted)] mt-0.5">{t('kpi.upcoming')}</div>
            </div>
          </div>
        </section>
      )}
    </>
  );
};
