import React, { useMemo } from 'react';
import { AnimeItem, AppSectionTab } from '../types';
import { Sparkles, RefreshCw, Plus, Download, Film, BookOpen, Newspaper, Tv } from 'lucide-react';
import type { GoogleAuthState } from '../hooks/useGoogleAuth';
import { GoogleAccountButton } from './GoogleAccountButton';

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
}) => {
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
      new Date().toLocaleDateString('ar-SA', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    []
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
      <header className="sticky top-0 z-40 h-14 sm:h-[60px] bg-slate-950/90 backdrop-blur-md border-b border-purple-900/30 transition-colors">
        <div className="app-container h-full flex items-center justify-between gap-2">
          {/* Start (right in RTL): Brand */}
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl bg-purple-600/20 border border-purple-500/35 text-purple-300 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm sm:text-base font-bold tracking-tight text-slate-100 truncate">
                السجل الشامل
              </span>
              <span className="hidden lg:inline-flex items-center rounded-md border border-purple-500/25 bg-purple-950/40 px-1.5 py-0.5 text-[10px] font-mono text-purple-300">
                V15
              </span>
            </div>
          </div>

          {/* Center: Desktop Section Switcher */}
          {onSelectSection && (
            <nav
              aria-label="أقسام السجل"
              className="hidden md:flex items-center gap-1 rounded-xl border border-purple-500/25 bg-slate-900/80 p-1 shrink-0"
            >
              <button
                type="button"
                onClick={() => onSelectSection('anime')}
                aria-current={activeSection === 'anime' ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeSection === 'anime'
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-900/40'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                <span>الأنمي</span>
                <span className="rounded-full bg-slate-950/50 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                  {stats.total}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onSelectSection('manga')}
                aria-current={activeSection === 'manga' ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeSection === 'manga'
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-900/40'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>المانجا</span>
                <span className="rounded-full bg-slate-950/50 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                  {mangaCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onSelectSection('authors')}
                aria-current={activeSection === 'authors' ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeSection === 'authors'
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-900/40'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70'
                }`}
              >
                <Newspaper className="h-3.5 w-3.5" />
                <span>أخبار الكتّاب</span>
                <span className="rounded-full bg-slate-950/50 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                  {authorsCount}
                </span>
              </button>
            </nav>
          )}

          {/* End (left in RTL): Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onOpenStremioSync && (
              <button
                type="button"
                onClick={onOpenStremioSync}
                title="مزامنة Stremio"
                aria-label="مزامنة Stremio"
                className="relative hidden md:inline-flex xl:hidden items-center justify-center rounded-lg border border-indigo-500/40 bg-indigo-950/40 p-2 text-indigo-200 hover:bg-indigo-900/60 transition cursor-pointer touch-btn"
              >
                <Tv className="w-4 h-4" />
                {stremioPendingCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 text-[9px] font-bold text-slate-950 tabular-nums">
                    {stremioPendingCount}
                  </span>
                )}
              </button>
            )}
            {googleAuth && <GoogleAccountButton auth={googleAuth} />}
            <button
              type="button"
              onClick={() => {
                import('../utils/exportHtml').then(m => m.exportOfflineHTML(animeList));
              }}
              title="تحميل كود وقاعدة بيانات السجل كملف HTML أوفلاين"
              aria-label="تحميل السجل أوفلاين"
              className="touch-btn inline-flex items-center justify-center gap-1.5 px-2.5 xl:px-3 py-1.5 sm:py-2 bg-gradient-to-r from-purple-900/60 to-indigo-900/60 hover:from-purple-800/80 hover:to-indigo-800/80 text-purple-200 border border-purple-500/40 rounded-lg text-xs font-medium transition-all shadow-md active:scale-95 cursor-pointer"
            >
              <Download className="w-4 h-4 text-purple-300 shrink-0" />
              <span className="hidden xl:inline">تحميل السجل (Offline)</span>
            </button>
            <button
              type="button"
              onClick={handlePrimaryAdd}
              title={isMangaTab ? 'إضافة مانجا جديدة' : 'إضافة أنمي جديد'}
              aria-label={isMangaTab ? 'إضافة مانجا جديدة' : 'إضافة أنمي جديد'}
              className="touch-btn inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-semibold transition-all shadow-lg shadow-purple-600/20 active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{isMangaTab ? 'إضافة مانجا' : 'إضافة أنمي'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm('هل أنت متأكد من استعادة البيانات الأولية الأساسية؟')) {
                  onResetData();
                }
              }}
              title="استعادة السجل الأولي"
              aria-label="استعادة السجل الأولي"
              className="touch-btn inline-flex items-center justify-center p-2 text-slate-400 hover:text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs transition-all active:scale-95 cursor-pointer"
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
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-slate-100">
                السجل الشامل للأنميات
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                مُحدّث بمواسم وأفلام 2026 • {currentDateStr}
              </p>
            </div>
            <div className="text-xs sm:text-sm font-medium flex items-center gap-2 shrink-0">
              <span className="text-slate-400">نسبة الإكمال العامة</span>
              <span className="text-emerald-400 font-mono font-bold text-sm sm:text-base tabular-nums">
                {stats.percent}%
              </span>
            </div>
          </div>

          {/* Global Progress Bar */}
          <div className="mt-3">
            <div className="h-2.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800/80 p-0.5">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-700 ease-out shadow-sm shadow-emerald-500/50"
                style={{ width: `${stats.percent}%` }}
              />
            </div>
          </div>

          {/* Statistics Grid */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 sm:gap-3 mt-4">
            <div className="bg-slate-900/70 border border-purple-900/20 rounded-xl p-2.5 text-center">
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-100">{stats.total}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">الإجمالي</div>
            </div>
            <div className="bg-slate-900/70 border border-emerald-900/20 rounded-xl p-2.5 text-center">
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-400">{stats.done}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">مكتمل</div>
            </div>
            <div className="bg-slate-900/70 border border-amber-900/20 rounded-xl p-2.5 text-center">
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-amber-400">{stats.watching}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">يتابع</div>
            </div>
            <div className="bg-slate-900/70 border border-rose-900/20 rounded-xl p-2.5 text-center">
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-rose-400">{stats.paused}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">متوقف</div>
            </div>
            <div className="bg-slate-900/70 border border-orange-900/20 rounded-xl p-2.5 text-center">
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-orange-400">{stats.later}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">لاحقاً</div>
            </div>
            <div className="bg-slate-900/70 border border-blue-900/20 rounded-xl p-2.5 text-center">
              <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-blue-400">{stats.upcoming}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">قادماً</div>
            </div>
          </div>
        </section>
      )}
    </>
  );
};
