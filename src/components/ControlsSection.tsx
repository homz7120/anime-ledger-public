import React from 'react';
import { AnimeCategory, AnimeStatus } from '../types';
import { getCategoryMeta, STATUSES } from '../data/constants';
import { Search, Filter, SortAsc, Plus, Globe, Loader2, Dices, LayoutGrid, List, Tv } from 'lucide-react';

interface ControlsSectionProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedCategory: AnimeCategory | 'all';
  onSelectCategory: (cat: AnimeCategory | 'all') => void;
  availableCategories: AnimeCategory[];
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
}

export const ControlsSection: React.FC<ControlsSectionProps> = ({
  searchQuery,
  onSearchChange,
  selectedCategory,
  onSelectCategory,
  availableCategories,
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
}) => {
  return (
    <section className="px-4 sm:px-8 py-5 border-y border-purple-900/10 bg-slate-950/40">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Search & Main Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => onSearchChange(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && searchQuery.trim() && !onlineSearching) {
                  e.preventDefault();
                  onSearchOnline();
                }
              }}
              placeholder="بحث عن أنمي بالعربية أو الإنجليزية (Enter للبحث العالمي)..."
              className="w-full bg-slate-900 border border-slate-800 rounded-xl pr-10 pl-4 py-2 text-xs sm:text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-purple-500 transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => onSearchChange('')}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenQuickWatch}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-950/35 px-3 py-2 text-xs font-medium text-amber-200 transition hover:bg-amber-900/50 cursor-pointer"
              title="اقتراح عشوائي ذكي من قائمتك"
            >
              <Dices className="h-3.5 w-3.5" />
              <span>ماذا أشاهد؟</span>
            </button>
            <button
              type="button"
              onClick={onOpenStremioSync}
              className="relative inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-500/45 bg-indigo-950/40 px-3 py-2 text-xs font-medium text-indigo-200 transition hover:bg-indigo-900/60 cursor-pointer"
              title="مزامنة الحلقات المعلّمة بصح ✓ من Stremio عبر لوحة المعاينة"
            >
              <Tv className="h-3.5 w-3.5" />
              <span>Stremio</span>
              {stremioPendingCount > 0 && (
                <span className="rounded-full bg-emerald-500 px-1.5 py-0.2 text-[10px] font-bold text-slate-950">
                  {stremioPendingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onSearchOnline}
              disabled={!searchQuery.trim() || onlineSearching}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-700/50 bg-cyan-950/40 px-3 py-2 text-xs font-medium text-cyan-200 transition hover:bg-cyan-900/60 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              title="ابحث عبر AniList أولاً، ثم MyAnimeList (Jikan)، ثم Kitsu"
            >
              {onlineSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
              <span>{onlineSearching ? 'جارٍ البحث' : 'بحث عالمي'}</span>
            </button>
            <div className="flex items-center rounded-xl border border-slate-800 bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => onViewModeChange('cards')}
                title="عرض البطاقات"
                className={`rounded-lg p-1.5 transition ${viewMode === 'cards' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('compact')}
                title="عرض مضغوط"
                className={`rounded-lg p-1.5 transition ${viewMode === 'compact' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-300">
              <SortAsc className="w-3.5 h-3.5 text-purple-400" />
              <select
                value={sortBy}
                onChange={e => onSortChange(e.target.value as any)}
                className="bg-transparent border-none text-slate-200 text-xs focus:outline-none cursor-pointer"
              >
                <option value="default" className="bg-slate-900">الترتيب الافتراضي</option>
                <option value="rating" className="bg-slate-900">أعلى التقييمات ★</option>
                <option value="episodes" className="bg-slate-900">أكثر الحلقات 🎬</option>
                <option value="name" className="bg-slate-900">أبجدياً (الأسم)</option>
              </select>
            </div>

            <button
              onClick={onOpenAddModal}
              className="sm:hidden flex items-center justify-center gap-1 bg-purple-600 text-white px-3 py-2 rounded-xl text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة</span>
            </button>
          </div>
        </div>

        {/* Categories Filter Tabs */}
        <div>
          <div className="text-[11px] text-slate-500 mb-2 font-medium flex items-center gap-1">
            <Filter className="w-3 h-3" />
            <span>التصنيفات:</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => onSelectCategory('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                  : 'bg-slate-900/60 text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              الكل
            </button>
            {availableCategories.map(key => {
              const meta = getCategoryMeta(key);
              const isSelected = selectedCategory === key;
              return (
                <button
                  key={key}
                  onClick={() => onSelectCategory(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1 cursor-pointer ${
                    isSelected
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                      : 'bg-slate-900/60 text-slate-400 border border-slate-800 hover:text-slate-200'
                  }`}
                  style={isSelected ? { backgroundColor: meta.hex, color: '#ffffff' } : {}}
                >
                  <span>{meta.icon}</span>
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Status Filter Pills */}
        <div>
          <div className="text-[11px] text-slate-500 mb-2 font-medium">الحالة:</div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => onSelectStatus('all')}
              className={`px-2.5 py-1 rounded-md text-[11px] transition-all cursor-pointer ${
                selectedStatus === 'all'
                  ? 'bg-slate-200 text-slate-950 font-bold'
                  : 'bg-slate-900/40 text-slate-400 border border-slate-800 hover:text-slate-300'
              }`}
            >
              جميع الحالات
            </button>
            {Object.entries(STATUSES).map(([key, meta]) => {
              const isSelected = selectedStatus === key;
              return (
                <button
                  key={key}
                  onClick={() => onSelectStatus(key as AnimeStatus)}
                  className={`px-2.5 py-1 rounded-md text-[11px] transition-all cursor-pointer flex items-center gap-1 ${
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
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
