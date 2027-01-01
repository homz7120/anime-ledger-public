import React, { useState } from 'react';
import { AnimeCategory, AnimeStatus, CategorySystem } from '../types';
import { STATUSES } from '../data/constants';
import { getCategoryMeta } from '../lib/categories';
import { useI18n } from '../lib/i18n';
import {
  Search,
  Filter,
  SortAsc,
  Plus,
  Globe,
  Loader2,
  Dices,
  LayoutGrid,
  List,
  Tv,
  SlidersHorizontal,
  RotateCcw,
  Tags,
  X,
} from 'lucide-react';

interface ControlsSectionProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedCategory: AnimeCategory | 'all';
  onSelectCategory: (cat: AnimeCategory | 'all') => void;
  availableCategories: AnimeCategory[];
  categoryCounts?: Record<string, number>;
  categorySystem?: CategorySystem;
  onCategorySystemChange?: (next: CategorySystem) => void;
  multiCategoryEnabled?: boolean;
  onMultiCategoryChange?: (next: boolean) => void;
  onOpenRecategorize?: () => void;
  selectedStatus: AnimeStatus | 'all';
  onSelectStatus: (st: AnimeStatus | 'all') => void;
  sortBy: 'default' | 'rating' | 'episodes' | 'name';
  onSortChange: (sort: 'default' | 'rating' | 'episodes' | 'name') => void;
  viewMode: 'cards' | 'compact';
  onViewModeChange: (mode: 'cards' | 'compact') => void;
  onOpenQuickWatch: () => void;
  onOpenStremioSync: () => void;
  stremioPendingCount?: number;
  onOpenAddModal: () => void;
  onSearchOnline: () => void;
  onlineSearching: boolean;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  totalCount?: number;
  filteredCount?: number;
  onResetFilters?: () => void;
}

export const ControlsSection: React.FC<ControlsSectionProps> = ({
  searchQuery,
  onSearchChange,
  selectedCategory,
  onSelectCategory,
  availableCategories,
  categoryCounts = {},
  categorySystem = 'expanded',
  onCategorySystemChange,
  multiCategoryEnabled = true,
  onMultiCategoryChange,
  onOpenRecategorize,
  selectedStatus,
  onSelectStatus,
  sortBy,
  onSortChange,
  viewMode,
  onViewModeChange,
  onOpenQuickWatch,
  onOpenStremioSync,
  stremioPendingCount = 0,
  onOpenAddModal,
  onSearchOnline,
  onlineSearching,
  searchInputRef,
  totalCount,
  filteredCount,
  onResetFilters,
}) => {
  const { t, statusLabel, categoryLabel, fmtNum } = useI18n();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const activeFilterCount =
    (selectedCategory !== 'all' ? 1 : 0) + (selectedStatus !== 'all' ? 1 : 0);
  const hasAnyActiveFilter =
    activeFilterCount > 0 || searchQuery.trim().length > 0 || sortBy !== 'default';

  const handleReset = () => {
    if (onResetFilters) {
      onResetFilters();
    } else {
      onSearchChange('');
      onSelectCategory('all');
      onSelectStatus('all');
      onSortChange('default');
    }
  };

  return (
    <section className="app-header sticky top-14 sm:top-[60px] z-30 border-b border-purple-900/20 bg-slate-950/90 backdrop-blur-md">
      <div className="app-container py-2.5 sm:py-3.5 space-y-2.5 sm:space-y-3">
        {/* Search & Main Actions Row */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-1 min-w-0 lg:max-w-lg">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-500 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                dir="auto"
                value={searchQuery}
                onChange={e => onSearchChange(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && searchQuery.trim() && !onlineSearching) {
                    e.preventDefault();
                    onSearchOnline();
                  } else if (e.key === 'Escape') {
                    if (searchQuery) {
                      onSearchChange('');
                    } else {
                      e.currentTarget.blur();
                    }
                  }
                }}
                placeholder={t('controls.searchPlaceholder')}
                aria-label={t('controls.searchAria')}
                className="w-full min-h-[42px] sm:min-h-[38px] bg-slate-900 border border-slate-800 rounded-xl ps-10 pe-10 py-1.5 text-base sm:text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-purple-500 transition-colors"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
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

            {/* Mobile Filter Drawer Toggle */}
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

          {/* Action Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5 sm:pb-0">
            <button
              type="button"
              onClick={onOpenQuickWatch}
              className="touch-btn shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-950/35 px-3 min-h-[40px] sm:min-h-[36px] text-xs font-medium text-amber-200 transition hover:bg-amber-900/50 cursor-pointer"
              title={t('controls.quickWatchTitle')}
            >
              <Dices className="h-3.5 w-3.5" />
              <span>{t('controls.quickWatch')}</span>
            </button>
            <button
              type="button"
              onClick={onOpenStremioSync}
              className="touch-btn shrink-0 relative inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-500/45 bg-indigo-950/40 px-3 min-h-[40px] sm:min-h-[36px] text-xs font-medium text-indigo-200 transition hover:bg-indigo-900/60 cursor-pointer"
              title={t('controls.stremioTitle')}
            >
              <Tv className="h-3.5 w-3.5" />
              <span>{t('nav.stremio')}</span>
              {stremioPendingCount > 0 && (
                <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950 tabular-nums">
                  {stremioPendingCount}
                </span>
              )}
            </button>
            {onOpenRecategorize && (
              <button
                type="button"
                onClick={onOpenRecategorize}
                className="touch-btn shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-3 min-h-[40px] sm:min-h-[36px] text-xs font-medium text-emerald-200 transition hover:bg-emerald-900/50 cursor-pointer"
                title={t('controls.recategorizeTitle')}
              >
                <Tags className="h-3.5 w-3.5" />
                <span>{t('controls.recategorize')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSearchOnline}
              disabled={!searchQuery.trim() || onlineSearching}
              className="touch-btn shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-700/50 bg-cyan-950/40 px-3 min-h-[40px] sm:min-h-[36px] text-xs font-medium text-cyan-200 transition hover:bg-cyan-900/60 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              title={t('controls.globalSearchTitle')}
            >
              {onlineSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
              <span>{onlineSearching ? t('controls.searching') : t('controls.globalSearch')}</span>
            </button>
            <div className="shrink-0 flex items-center rounded-xl border border-slate-800 bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => onViewModeChange('cards')}
                title={t('controls.viewCards')}
                aria-label={t('controls.viewCards')}
                aria-pressed={viewMode === 'cards'}
                className={`touch-btn inline-flex items-center justify-center rounded-lg px-2.5 min-h-[36px] sm:min-h-[32px] transition cursor-pointer ${viewMode === 'cards' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
              >
                <LayoutGrid className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('compact')}
                title={t('controls.viewCompact')}
                aria-label={t('controls.viewCompact')}
                aria-pressed={viewMode === 'compact'}
                className={`touch-btn inline-flex items-center justify-center rounded-lg px-2.5 min-h-[36px] sm:min-h-[32px] transition cursor-pointer ${viewMode === 'compact' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
              >
                <List className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              </button>
            </div>
            <div className="shrink-0 flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-xl px-2.5 min-h-[40px] sm:min-h-[36px] text-xs text-slate-300">
              <SortAsc className="w-3.5 h-3.5 text-purple-400 shrink-0" />
              <select
                value={sortBy}
                onChange={e => onSortChange(e.target.value as 'default' | 'rating' | 'episodes' | 'name')}
                aria-label={t('controls.sortAria')}
                className="bg-transparent border-none text-slate-200 text-xs focus:outline-none cursor-pointer"
              >
                <option value="default" className="bg-slate-900">{t('controls.sortDefault')}</option>
                <option value="rating" className="bg-slate-900">{t('controls.sortRating')}</option>
                <option value="episodes" className="bg-slate-900">{t('controls.sortEpisodes')}</option>
                <option value="name" className="bg-slate-900">{t('controls.sortName')}</option>
              </select>
            </div>
            <button
              type="button"
              onClick={onOpenAddModal}
              className="hidden sm:inline-flex md:hidden shrink-0 items-center justify-center gap-1 bg-purple-600 text-white px-3 min-h-[36px] rounded-xl text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('nav.add')}</span>
            </button>
          </div>
        </div>

        {/* Always-visible dual-category & multi-category toggles (reachable on mobile & desktop) */}
        {(onCategorySystemChange || onMultiCategoryChange) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/45 px-2.5 py-1.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {onCategorySystemChange && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-400 font-medium">{t('controls.categorySystem')}</span>
                  <div
                    role="group"
                    aria-label={t('controls.categorySystem')}
                    className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-950 p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={categorySystem === 'expanded'}
                      onClick={() => onCategorySystemChange('expanded')}
                      className={`touch-chip px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                        categorySystem === 'expanded'
                          ? 'bg-cyan-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t('controls.categoryExpanded')}
                    </button>
                    <button
                      type="button"
                      aria-pressed={categorySystem === 'legacy'}
                      onClick={() => onCategorySystemChange('legacy')}
                      className={`touch-chip px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                        categorySystem === 'legacy'
                          ? 'bg-amber-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t('controls.categoryLegacy')}
                    </button>
                  </div>
                </div>
              )}

              {onMultiCategoryChange && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-400 font-medium">{t('controls.filterMode')}</span>
                  <div
                    role="group"
                    aria-label={t('controls.filterMode')}
                    className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-950 p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={multiCategoryEnabled}
                      onClick={() => onMultiCategoryChange(true)}
                      className={`touch-chip px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                        multiCategoryEnabled
                          ? 'bg-purple-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t('controls.multiCategory')}
                    </button>
                    <button
                      type="button"
                      aria-pressed={!multiCategoryEnabled}
                      onClick={() => onMultiCategoryChange(false)}
                      className={`touch-chip px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                        !multiCategoryEnabled
                          ? 'bg-purple-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t('controls.primaryOnly')}
                    </button>
                  </div>
                </div>
              )}
            </div>
            {typeof totalCount === 'number' && (
              <div className="hidden sm:flex items-center gap-2 text-slate-400 tabular-nums">
                <span>
                  {t('controls.all')}: <strong className="text-slate-200">{fmtNum(totalCount)}</strong>
                </span>
                {selectedCategory !== 'all' && typeof filteredCount === 'number' && (
                  <span>
                    • {t('controls.shown')} <strong className="text-purple-300">{fmtNum(filteredCount)}</strong>
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Collapsible on mobile / always visible on md+ Category & Status Filter Rails */}
        <div className={`${mobileFiltersOpen ? 'block' : 'hidden'} md:block space-y-2.5 pt-1`}>
          {/* Dynamic Categories Filter Tabs */}
          <div className="flex flex-col md:flex-row md:items-center gap-1.5 md:gap-2">
            <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1 shrink-0 md:w-24">
              <Filter className="w-3 h-3" />
              <span>{t('controls.categories')}</span>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x md:flex-wrap pb-0.5 md:pb-0">
              <button
                type="button"
                onClick={() => onSelectCategory('all')}
                className={`touch-chip shrink-0 snap-start px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                    : 'bg-slate-900/60 text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {t('controls.all')}
              </button>
              {availableCategories.map(key => {
                const meta = getCategoryMeta(key);
                const isSelected = selectedCategory === key;
                const count = categoryCounts[key];
                return (
                  <button
                    type="button"
                    key={key}
                    onClick={() => onSelectCategory(key)}
                    className={`touch-chip shrink-0 snap-start px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1 cursor-pointer ${
                      isSelected
                        ? 'text-white shadow-md'
                        : 'bg-slate-900/60 text-slate-400 border border-slate-800 hover:text-slate-200'
                    }`}
                    style={isSelected ? { backgroundColor: meta.hex, color: '#ffffff' } : {}}
                  >
                    <span>{meta.icon}</span>
                    <span>{categoryLabel(key)}</span>
                    {typeof count === 'number' && count > 0 && key !== 'watchlater' && (
                      <span className={`text-[10px] font-mono tabular-nums ${isSelected ? 'text-white/85' : 'text-slate-500'}`}>
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Status Filter Pills */}
          <div className="flex flex-col md:flex-row md:items-center gap-1.5 md:gap-2">
            <div className="text-[11px] text-slate-500 font-medium shrink-0 md:w-24">{t('controls.status')}</div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x md:flex-wrap pb-0.5 md:pb-0">
              <button
                type="button"
                onClick={() => onSelectStatus('all')}
                className={`touch-chip shrink-0 snap-start px-2.5 py-1 rounded-md text-[11px] transition-all cursor-pointer ${
                  selectedStatus === 'all'
                    ? 'bg-slate-200 text-slate-950 font-bold'
                    : 'bg-slate-900/40 text-slate-400 border border-slate-800 hover:text-slate-300'
                }`}
              >
                {t('controls.allStatuses')}
              </button>
              {Object.entries(STATUSES).map(([key, meta]) => {
                const isSelected = selectedStatus === key;
                return (
                  <button
                    type="button"
                    key={key}
                    onClick={() => onSelectStatus(key as AnimeStatus)}
                    className={`touch-chip shrink-0 snap-start px-2.5 py-1 rounded-md text-[11px] transition-all cursor-pointer flex items-center gap-1 ${
                      isSelected
                        ? 'font-bold'
                        : 'bg-slate-900/40 text-slate-400 border border-slate-800 hover:text-slate-300'
                    }`}
                    style={
                      isSelected
                        ? { backgroundColor: `${meta.color}25`, color: meta.color, border: `1px solid ${meta.color}60` }
                        : {}
                    }
                  >
                    <span style={{ color: meta.color }}>{meta.dot}</span>
                    <span>{statusLabel(key as AnimeStatus)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Active Filter Summary & Reset */}
        {hasAnyActiveFilter && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-400 border-t border-slate-800/60">
            <span className="tabular-nums">
              {typeof filteredCount === 'number' && typeof totalCount === 'number'
                ? t('controls.showingOf', { filtered: fmtNum(filteredCount), total: fmtNum(totalCount) })
                : t('controls.filterActive')}
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="touch-chip inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-950/30 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-900/40 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{t('controls.resetFilters')}</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
