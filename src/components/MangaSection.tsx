import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Filter,
  Globe,
  LayoutGrid,
  List,
  Loader2,
  Pin,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  SortAsc,
  X,
} from 'lucide-react';
import {
  AnimeCategory,
  AnimeStatus,
  CategorySystem,
  MangaAuthorInfo,
  MangaItem,
  MangaSearchResult,
  NewManga,
} from '../types';
import { STATUSES } from '../data/constants';
import { getCategoryMeta, inferCategoryFromGenres } from '../lib/categories';
import { normalizeSearchText } from '../lib/animeList';
import { searchManga } from '../services/mangaApi';
import { MangaCard } from './MangaCard';
import { getGridColumnsClass, type GridColumnsMode } from '../lib/appSettings';
import { useI18n } from '../lib/i18n';

interface MangaSectionProps {
  mangaList: MangaItem[];
  onAddManga: (manga: NewManga) => void;
  onUpdateChapter: (id: number, chapter: number) => void;
  onUpdateStatus: (id: number, status: AnimeStatus) => void;
  onUpdateRating: (id: number, rating: number | null) => void;
  onDeleteManga: (id: number) => void;
  onOpenAddModal: () => void;
  onFollowAuthor?: (author: MangaAuthorInfo, mangaTitle: string) => void;
  isAuthorFollowed?: (author: MangaAuthorInfo) => boolean;
  viewMode?: 'cards' | 'compact';
  onViewModeChange?: (mode: 'cards' | 'compact') => void;
  sortBy?: 'default' | 'rating' | 'chapters' | 'name';
  onSortChange?: (sort: 'default' | 'rating' | 'chapters' | 'name') => void;
  pinnedMangaIds?: number[];
  onTogglePinManga?: (id: number) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  categorySystem?: CategorySystem;
  gridColumns?: GridColumnsMode;
  showGlobalRatings?: boolean;
  showPersonalRatings?: boolean;
  hideSpoilers?: boolean;
  confirmBeforeDelete?: boolean;
}

export const MangaSection: React.FC<MangaSectionProps> = ({
  mangaList,
  onAddManga,
  onUpdateChapter,
  onUpdateStatus,
  onUpdateRating,
  onDeleteManga,
  onOpenAddModal,
  onFollowAuthor,
  isAuthorFollowed,
  viewMode: syncedViewMode,
  onViewModeChange,
  sortBy: syncedSortBy,
  onSortChange,
  pinnedMangaIds = [],
  onTogglePinManga,
  searchInputRef,
  categorySystem = 'expanded' as CategorySystem,
  gridColumns = 'auto' as GridColumnsMode,
  showGlobalRatings = true,
  showPersonalRatings = true,
  hideSpoilers = false,
  confirmBeforeDelete = true,
}) => {
  const { t, lang, statusLabel, categoryLabel, fmtNum } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [selectedCategory, setSelectedCategory] = useState<AnimeCategory | 'all'>('all');
  const [selectedStatus, setSelectedStatus] = useState<AnimeStatus | 'all'>('all');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [localSortBy, setLocalSortBy] = useState<'default' | 'rating' | 'chapters' | 'name'>('default');
  const [localViewMode, setLocalViewMode] = useState<'cards' | 'compact'>('cards');
  const sortBy = syncedSortBy ?? localSortBy;
  const viewMode = syncedViewMode ?? localViewMode;
  const setSortBy = (next: 'default' | 'rating' | 'chapters' | 'name') => {
    setLocalSortBy(next);
    onSortChange?.(next);
  };
  const setViewMode = (next: 'cards' | 'compact') => {
    setLocalViewMode(next);
    onViewModeChange?.(next);
  };

  const [onlineResults, setOnlineResults] = useState<MangaSearchResult[]>([]);
  const [onlineSearching, setOnlineSearching] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineQuery, setOnlineQuery] = useState('');

  const availableMangaCategories = useMemo<AnimeCategory[]>(() => {
    const present = new Set<AnimeCategory>();
    for (const m of mangaList) {
      if (m.category && m.category !== 'secret') {
        present.add(m.category);
      }
    }
    return Array.from(present);
  }, [mangaList]);

  useEffect(() => {
    if (selectedCategory !== 'all' && !availableMangaCategories.includes(selectedCategory)) {
      setSelectedCategory('all');
    }
  }, [selectedCategory, availableMangaCategories]);

  const handleOnlineSearch = async () => {
    const q = searchQuery.trim();
    if (!q || onlineSearching) return;
    setOnlineQuery(q);
    setOnlineSearching(true);
    setOnlineError(null);
    setOnlineResults([]);
    try {
      const results = await searchManga(q);
      setOnlineResults(results);
      if (results.length === 0) {
        setOnlineError(t('manga.onlineNoResults'));
      }
    } catch {
      setOnlineError(t('manga.onlineError'));
    } finally {
      setOnlineSearching(false);
    }
  };

  const addOnlineManga = (item: MangaSearchResult) => {
    const inferredCategory: AnimeCategory = inferCategoryFromGenres(item.genres, {
      title: `${item.nameAr || ''} ${item.nameEn || ''}`,
      synopsis: item.synopsis,
      year: item.year ?? null,
      fallback: 'misc',
      categorySystem,
    });
    onAddManga({
      name: (item.nameAr || item.nameEn || onlineQuery).trim(),
      nameEn: (item.nameEn || item.nameAr || onlineQuery).trim(),
      nameJp: item.nameJp ?? null,
      status: 'watchlater',
      category: inferredCategory,
      rating: null,
      globalRating: item.rating ?? null,
      chapters: item.chapters > 0 ? item.chapters : 0,
      readChapters: 0,
      volumes: item.volumes ?? null,
      synopsis: item.synopsis || t('card.noSynopsis'),
      chapterStopped: null,
      imageUrl: item.imageUrl || null,
      malId: item.malId ?? null,
      anilistId: item.anilistId ?? null,
      mediaFormat: item.format ?? null,
      publishingStatus: item.status ?? null,
      authors: Array.isArray(item.authors) ? item.authors : [],
      metadataSource: item.source ?? 'AniList',
    });
  };

  const stats = useMemo(() => {
    let done = 0;
    let watching = 0;
    let paused = 0;
    let later = 0;
    let totalChaptersRead = 0;
    for (const m of mangaList) {
      if (m.status === 'done') done += 1;
      else if (m.status === 'watching') watching += 1;
      else if (m.status === 'paused' || m.status === 'partial') paused += 1;
      else if (m.status === 'watchlater') later += 1;
      totalChaptersRead += Math.max(0, m.readChapters || 0);
    }
    return { total: mangaList.length, done, watching, paused, later, totalChaptersRead };
  }, [mangaList]);

  const pinnedSet = useMemo(() => new Set(pinnedMangaIds), [pinnedMangaIds]);

  const filteredManga = useMemo(() => {
    const list = mangaList.filter(manga => {
      if (selectedCategory !== 'all' && manga.category !== selectedCategory) return false;
      if (selectedStatus !== 'all' && manga.status !== selectedStatus) return false;
      if (deferredSearchQuery.trim()) {
        const q = normalizeSearchText(deferredSearchQuery);
        if (!q) return true;
        const fields = [
          manga.name,
          manga.nameEn,
          manga.nameJp,
          manga.synopsis,
          ...(manga.authors || []).flatMap(a => [a.nameEn, a.nameJp]),
          STATUSES[manga.status]?.label,
          manga.category,
          getCategoryMeta(manga.category).label,
        ]
          .map(normalizeSearchText)
          .filter(Boolean);
        if (!fields.some(f => f.includes(q))) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'rating') {
      sorted.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
    } else if (sortBy === 'chapters') {
      sorted.sort((a, b) => (b.readChapters || 0) - (a.readChapters || 0));
    } else if (sortBy === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name, lang === 'en' ? 'en' : 'ar'));
    }
    if (pinnedSet.size > 0) {
      sorted.sort((a, b) => Number(pinnedSet.has(b.id)) - Number(pinnedSet.has(a.id)));
    }
    return sorted;
  }, [mangaList, selectedCategory, selectedStatus, deferredSearchQuery, sortBy, pinnedSet]);

  const activeFilterCount =
    (selectedCategory !== 'all' ? 1 : 0) + (selectedStatus !== 'all' ? 1 : 0);
  const hasAnyActiveFilter =
    activeFilterCount > 0 || searchQuery.trim().length > 0 || sortBy !== 'default';

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedStatus('all');
    setSortBy('default');
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Manga Stats Strip */}
      <section className="app-container">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 sm:gap-3">
          <div className="bg-slate-900/70 border border-purple-900/20 rounded-xl p-2.5 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-100">{stats.total}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{t('manga.kpiTotal')}</div>
          </div>
          <div className="bg-slate-900/70 border border-emerald-900/20 rounded-xl p-2.5 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-400">{stats.done}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{t('manga.kpiDone')}</div>
          </div>
          <div className="bg-slate-900/70 border border-amber-900/20 rounded-xl p-2.5 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-amber-400">{stats.watching}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{t('manga.kpiReading')}</div>
          </div>
          <div className="bg-slate-900/70 border border-rose-900/20 rounded-xl p-2.5 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-rose-400">{stats.paused}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{t('manga.kpiPaused')}</div>
          </div>
          <div className="bg-slate-900/70 border border-orange-900/20 rounded-xl p-2.5 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-orange-400">{stats.later}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{t('manga.kpiLater')}</div>
          </div>
          <div className="bg-slate-900/70 border border-cyan-900/20 rounded-xl p-2.5 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-cyan-300">{stats.totalChaptersRead}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{t('manga.kpiChapters')}</div>
          </div>
        </div>
      </section>

      {/* Sticky Controls */}
      <section className="sticky top-14 sm:top-[60px] z-30 border-y border-purple-900/20 bg-slate-950/90 backdrop-blur-md">
        <div className="app-container py-2.5 sm:py-3.5 space-y-2.5 sm:space-y-3">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-1 min-w-0 lg:max-w-lg">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-500 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && searchQuery.trim() && !onlineSearching) {
                      e.preventDefault();
                      void handleOnlineSearch();
                    } else if (e.key === 'Escape') {
                      if (searchQuery) {
                        setSearchQuery('');
                      } else {
                        e.currentTarget.blur();
                      }
                    }
                  }}
                  placeholder={t('manga.searchPlaceholder')}
                  aria-label={t('manga.searchAria')}
                  className="w-full min-h-[42px] sm:min-h-[38px] bg-slate-900 border border-slate-800 rounded-xl ps-10 pe-10 py-1.5 text-base sm:text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-purple-500"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('controls.clearSearch')}
                    className="absolute end-1 top-1/2 -translate-y-1/2 flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : (
                  <kbd className="hidden lg:inline-flex items-center justify-center absolute end-2.5 top-1/2 -translate-y-1/2 rounded border border-slate-700 bg-slate-950/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 pointer-events-none">
                    /
                  </kbd>
                )}
              </div>

              <button
                type="button"
                onClick={() => setMobileFiltersOpen(prev => !prev)}
                aria-expanded={mobileFiltersOpen}
                className={`md:hidden touch-btn inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 min-h-[42px] text-xs font-semibold shrink-0 transition cursor-pointer ${
                  mobileFiltersOpen || activeFilterCount > 0
                    ? 'border-purple-500/50 bg-purple-950/60 text-purple-200'
                    : 'border-slate-800 bg-slate-900 text-slate-300'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span>{t('controls.filters')}</span>
                {activeFilterCount > 0 && (
                  <span className="rounded-full bg-purple-600 px-1.5 py-0.5 font-mono text-[10px] text-white tabular-nums">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5 sm:pb-0">
              <button
                type="button"
                onClick={() => void handleOnlineSearch()}
                disabled={!searchQuery.trim() || onlineSearching}
                className="touch-btn shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-700/50 bg-cyan-950/40 px-3 min-h-[40px] sm:min-h-[36px] text-xs font-medium text-cyan-200 hover:bg-cyan-900/60 disabled:opacity-40 cursor-pointer"
              >
                {onlineSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
                <span>{onlineSearching ? t('manga.searching') : t('manga.globalSearch')}</span>
              </button>
              <button
                type="button"
                onClick={onOpenAddModal}
                className="touch-btn shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 px-3.5 min-h-[40px] sm:min-h-[36px] text-xs font-semibold text-white shadow-lg shadow-purple-900/30 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('nav.addMangaFull')}</span>
              </button>
              <div className="shrink-0 flex items-center rounded-xl border border-slate-800 bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  aria-label={t('controls.viewCards')}
                  aria-pressed={viewMode === 'cards'}
                  className={`touch-btn inline-flex items-center justify-center rounded-lg px-2.5 min-h-[36px] sm:min-h-[32px] cursor-pointer ${viewMode === 'cards' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  <LayoutGrid className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('compact')}
                  aria-label={t('controls.viewCompact')}
                  aria-pressed={viewMode === 'compact'}
                  className={`touch-btn inline-flex items-center justify-center rounded-lg px-2.5 min-h-[36px] sm:min-h-[32px] cursor-pointer ${viewMode === 'compact' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  <List className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                </button>
              </div>
              <div className="shrink-0 flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-xl px-2.5 min-h-[40px] sm:min-h-[36px] text-xs text-slate-300">
                <SortAsc className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                <select
                  value={sortBy}
                  onChange={e => setSortBy(e.target.value as 'default' | 'rating' | 'chapters' | 'name')}
                  aria-label={t('manga.sortAria')}
                  className="bg-transparent border-none text-slate-200 text-xs focus:outline-none cursor-pointer"
                >
                  <option value="default" className="bg-slate-900">{t('controls.sortDefault')}</option>
                  <option value="rating" className="bg-slate-900">{t('controls.sortRating')}</option>
                  <option value="chapters" className="bg-slate-900">{t('manga.sortChapters')}</option>
                  <option value="name" className="bg-slate-900">{t('controls.sortName')}</option>
                </select>
              </div>
            </div>
          </div>

          <div className={`${mobileFiltersOpen ? 'block' : 'hidden'} md:block space-y-2.5 pt-1`}>
            <div className="flex flex-col md:flex-row md:items-center gap-1.5 md:gap-2">
              <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1 shrink-0 md:w-24">
                <Filter className="w-3 h-3" />
                <span>{t('controls.categories')}</span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x md:flex-wrap pb-0.5 md:pb-0">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`touch-chip shrink-0 snap-start px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    selectedCategory === 'all'
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                      : 'bg-slate-900/60 text-slate-400 border border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {t('controls.all')}
                </button>
                {availableMangaCategories.map(key => {
                  const meta = getCategoryMeta(key);
                  const active = selectedCategory === key;
                  return (
                    <button
                      type="button"
                      key={key}
                      onClick={() => setSelectedCategory(key)}
                      className={`touch-chip shrink-0 snap-start px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer ${
                        active
                          ? 'text-white shadow-md'
                          : 'bg-slate-900/60 text-slate-400 border border-slate-800 hover:text-slate-200'
                      }`}
                      style={active ? { backgroundColor: meta.hex, color: '#ffffff' } : {}}
                    >
                      <span>{meta.icon}</span>
                      <span>{categoryLabel(key)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-center gap-1.5 md:gap-2">
              <div className="text-[11px] text-slate-500 font-medium shrink-0 md:w-24">{t('manga.followStatusLabel')}</div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x md:flex-wrap pb-0.5 md:pb-0">
                <button
                  type="button"
                  onClick={() => setSelectedStatus('all')}
                  className={`touch-chip shrink-0 snap-start px-2.5 py-1 rounded-md text-[11px] cursor-pointer ${
                    selectedStatus === 'all'
                      ? 'bg-slate-200 text-slate-950 font-bold'
                      : 'bg-slate-900/40 text-slate-400 border border-slate-800 hover:text-slate-300'
                  }`}
                >
                  {t('controls.allStatuses')}
                </button>
                {Object.entries(STATUSES).map(([key, meta]) => {
                  const active = selectedStatus === key;
                  return (
                    <button
                      type="button"
                      key={key}
                      onClick={() => setSelectedStatus(key as AnimeStatus)}
                      className={`touch-chip shrink-0 snap-start px-2.5 py-1 rounded-md text-[11px] flex items-center gap-1 cursor-pointer ${
                        active
                          ? 'font-bold'
                          : 'bg-slate-900/40 text-slate-400 border border-slate-800 hover:text-slate-300'
                      }`}
                      style={
                        active
                          ? { backgroundColor: `${meta.color}25`, color: meta.color, border: `1px solid ${meta.color}60` }
                          : {}
                      }
                    >
                      <span style={{ color: meta.color }}>{meta.dot}</span>
                      <span>{categoryLabel(key)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {hasAnyActiveFilter && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-400 border-t border-slate-800/60">
              <span className="tabular-nums">
                {t('manga.showingOf', { filtered: fmtNum(filteredManga.length), total: fmtNum(mangaList.length) })}
              </span>
              <button
                type="button"
                onClick={resetFilters}
                className="touch-chip inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-950/30 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-900/40 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t('controls.resetFilters')}</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Inline Online Search Results */}
      {(onlineSearching || onlineError || onlineResults.length > 0) && (
        <section className="app-container">
          <div className="rounded-2xl border border-cyan-500/25 bg-slate-900/65 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-bold text-cyan-300">
                {t('manga.onlineResultsTitle', { query: onlineQuery })}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setOnlineResults([]);
                  setOnlineError(null);
                  setOnlineQuery('');
                }}
                aria-label={t('manga.onlineCloseAria')}
                className="touch-btn inline-flex items-center justify-center rounded-lg border border-slate-800 p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {onlineSearching && (
              <div className="flex items-center gap-2 text-xs text-slate-300 py-2">
                <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                <span>{t('manga.onlineLoading')}</span>
              </div>
            )}
            {onlineError && <p className="text-xs text-amber-300">{onlineError}</p>}
            {onlineResults.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 min-[1720px]:grid-cols-4 gap-3 sm:gap-4">
                {onlineResults.map((item, idx) => (
                  <div
                    key={`${item.anilistId ?? item.malId ?? idx}`}
                    className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
                  >
                    {item.imageUrl && (
                      <img
                        src={item.imageUrl}
                        alt={item.nameEn}
                        width={48}
                        height={64}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-12 h-16 object-cover rounded-md border border-slate-800 shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="text-xs font-bold text-slate-100 truncate">{item.nameEn}</div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        {item.chapters > 0 ? t('manga.chaptersCount', { count: fmtNum(item.chapters) }) : t('manga.ongoing')}
                        {item.volumes ? ` • ${t('manga.volumesCount', { count: fmtNum(item.volumes) })}` : ''}
                        {item.rating != null ? ` • ★ ${item.rating.toFixed(1)}` : ''}
                      </div>
                      {item.authors && item.authors.length > 0 && (
                        <div className="text-[10px] text-purple-300 truncate">
                          ✍️ {item.authors.map(a => a.nameEn).join(', ')}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => addOnlineManga(item)}
                        className="touch-chip mt-1 inline-flex items-center gap-1 rounded-lg bg-purple-600 hover:bg-purple-500 px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>{t('manga.addToList')}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Manga List */}
      <main className="app-container">
        {mangaList.length === 0 ? (
          <div className="mx-auto max-w-2xl rounded-2xl border border-purple-500/25 bg-gradient-to-b from-slate-900/80 to-slate-950/90 p-8 text-center shadow-2xl space-y-4">
            <BookOpen className="mx-auto h-10 w-10 text-purple-400" />
            <h2 className="text-lg sm:text-xl font-bold text-slate-100">
              {t('manga.emptyTitle')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              {t('manga.emptyDesc')}
            </p>
            <button
              type="button"
              onClick={onOpenAddModal}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 px-4 py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{t('manga.addFirst')}</span>
            </button>
          </div>
        ) : filteredManga.length === 0 ? (
          <div className="text-center py-12 bg-slate-900/30 border border-slate-800 rounded-2xl p-8 space-y-3">
            <p className="text-sm font-bold text-slate-300">{t('manga.noResults')}</p>
            <button
              type="button"
              onClick={resetFilters}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-950/40 px-4 py-2 text-xs font-semibold text-purple-200 hover:bg-purple-900/50 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('controls.clearFiltersAndSearch')}</span>
            </button>
          </div>
        ) : viewMode === 'compact' ? (
          <div className="divide-y divide-slate-800/80 overflow-hidden rounded-xl border border-slate-800 bg-slate-900/50">
            {filteredManga.map(manga => {
              const statusMeta = STATUSES[manga.status];
              return (
                <div
                  key={manga.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-800/40"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span dir="auto" className="truncate font-semibold text-slate-100">{manga.name}</span>
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[10px] border"
                        style={{
                          color: statusMeta.color,
                          backgroundColor: `${statusMeta.color}20`,
                          borderColor: `${statusMeta.color}40`,
                        }}
                      >
                        {statusLabel(manga.status)}
                      </span>
                    </div>
                    {manga.authors && manga.authors.length > 0 && (
                      <div dir="auto" className="truncate text-[10px] text-slate-500">
                        ✍️ {manga.authors.map(a => a.nameEn).join(', ')}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    {onTogglePinManga && (
                      <button
                        type="button"
                        onClick={() => onTogglePinManga(manga.id)}
                        title={pinnedSet.has(manga.id) ? t('card.unpin') : t('card.pinTop')}
                        aria-label={pinnedSet.has(manga.id) ? t('card.unpin') : t('card.pin')}
                        className={`touch-btn inline-flex items-center justify-center rounded border p-1.5 cursor-pointer ${
                          pinnedSet.has(manga.id)
                            ? 'border-amber-500/50 bg-amber-950/50 text-amber-300'
                            : 'border-slate-800 bg-slate-950 text-slate-500 hover:text-amber-200'
                        }`}
                      >
                        <Pin className={`h-3.5 w-3.5 ${pinnedSet.has(manga.id) ? 'fill-amber-400' : ''}`} />
                      </button>
                    )}
                    {showPersonalRatings && manga.rating != null && (
                      <span dir="ltr" className="text-[11px] font-semibold text-emerald-300 tabular-nums">★ {manga.rating}</span>
                    )}
                    <span dir="ltr" className="min-w-[60px] text-center font-mono tabular-nums text-[11px] text-slate-300">
                      {fmtNum(manga.readChapters)}/{manga.chapters > 0 ? fmtNum(manga.chapters) : t('manga.ongoing')}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateChapter(manga.id, Math.max(0, manga.readChapters - 1))}
                      aria-label={t('card.decCh')}
                      className="touch-btn inline-flex items-center justify-center rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateChapter(manga.id, manga.readChapters + 1)}
                      aria-label={t('card.incCh')}
                      className="touch-btn inline-flex items-center justify-center rounded bg-purple-600/80 px-2.5 py-1 text-xs font-semibold text-white hover:bg-purple-500 cursor-pointer"
                    >
                      +1
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className={`${getGridColumnsClass(gridColumns)} app-cards-grid gap-3 sm:gap-4`}>
            {filteredManga.map(manga => (
              <MangaCard
                key={manga.id}
                manga={manga}
                onUpdateChapter={onUpdateChapter}
                onUpdateStatus={onUpdateStatus}
                onUpdateRating={onUpdateRating}
                onDeleteManga={onDeleteManga}
                onFollowAuthor={onFollowAuthor}
                isAuthorFollowed={isAuthorFollowed}
                isPinned={pinnedSet.has(manga.id)}
                onTogglePin={onTogglePinManga}
                showGlobalRatings={showGlobalRatings}
                showPersonalRatings={showPersonalRatings}
                hideSpoilers={hideSpoilers}
                confirmBeforeDelete={confirmBeforeDelete}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
