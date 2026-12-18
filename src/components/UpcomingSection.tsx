import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimeItem, NewAnime, AnimeCategory } from '../types';
import { SeasonCheckProgress } from '../hooks/useSeasonChecker';
import { SeasonKind, daysUntil, describeSeasonInfo, formatArabicDate, KIND_LABELS, FORMAT_LABELS, normalizeTitle } from '../lib/seasons';
import { useSeasonalAiring, GENRE_METAS, WEEK_DAYS } from '../hooks/useSeasonalAiring';
import { AiringMediaItem, searchCleanAnime, CleanSearchResult } from '../services/anilist';
import { CATEGORY_COLORS, STATUSES } from '../data/constants';
import {
  Calendar,
  RefreshCw,
  Radio,
  Clock,
  Hammer,
  PauseCircle,
  ExternalLink,
  X,
  Search,
  Plus,
  Check,
  Layers,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  CalendarDays,
  Loader2,
  Bookmark,
} from 'lucide-react';

interface UpcomingSectionProps {
  animeList: AnimeItem[];
  progress: SeasonCheckProgress;
  lastCheckedAt: string | null;
  onCheckAll: () => void;
  onCancel: () => void;
  onAddAnime?: (anime: NewAnime) => void;
}

type Tab = 'all' | 'airing' | 'upcoming' | 'announced' | 'hiatus';
type ViewMode = 'airing_now' | 'my_seasons';
type ScheduleDisplayMode = 'weekly_grouped' | 'cards_grid';

const TAB_META: Record<Exclude<Tab, 'all'>, { icon: React.ReactNode; color: string }> = {
  airing: { icon: <Radio className="w-3.5 h-3.5" />, color: '#34d399' },
  upcoming: { icon: <Clock className="w-3.5 h-3.5" />, color: '#38bdf8' },
  announced: { icon: <Hammer className="w-3.5 h-3.5" />, color: '#a78bfa' },
  hiatus: { icon: <PauseCircle className="w-3.5 h-3.5" />, color: '#f87171' },
};

const KIND_ORDER: SeasonKind[] = ['airing', 'upcoming', 'announced', 'hiatus'];

function timeAgo(iso: string | null): string {
  if (!iso) return 'لم يتم الفحص بعد';
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return 'الآن';
  if (mins < 60) return `قبل ${mins} دقيقة`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `قبل ${hours} ساعة`;
  return `قبل ${Math.round(hours / 24)} يوم`;
}

function mapGenresToCategory(genres: string[] = []): AnimeCategory {
  const gLower = genres.map(g => g.toLowerCase());
  if (gLower.some(g => g.includes('romance') || g.includes('love'))) return 'romance';
  if (gLower.some(g => g.includes('psychological') || g.includes('mystery'))) return 'psychological';
  if (gLower.some(g => g.includes('action') || g.includes('adventure'))) return 'action';
  return 'action';
}

function formatAiringCountdown(seconds: number | null, airingAt: number | null): { text: string; isToday: boolean } {
  if (!seconds || seconds <= 0) {
    if (airingAt) {
      const date = new Date(airingAt * 1000);
      const dayNames = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
      return { text: `يُعرض يوم ${dayNames[date.getDay()]}`, isToday: false };
    }
    return { text: 'يُعرض حالياً', isToday: false };
  }

  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (days === 0 && hours < 24) {
    if (hours === 0) {
      return { text: `اليوم: خلال ${minutes} دقيقة`, isToday: true };
    }
    return { text: `اليوم: خلال ${hours} س و ${minutes} د`, isToday: true };
  }
  if (days === 1) {
    return { text: `غداً: خلال ${hours} ساعة`, isToday: false };
  }
  if (days <= 7) {
    return { text: `خلال ${days} أيام و ${hours} س`, isToday: false };
  }
  return { text: `خلال ${days} يوماً`, isToday: false };
}

export const UpcomingSection: React.FC<UpcomingSectionProps> = ({
  animeList,
  progress,
  lastCheckedAt,
  onCheckAll,
  onCancel,
  onAddAnime,
}) => {
  // وضع العرض: الافتراضي هو جدول الموسم والبث لخدمة طلب المستخدم، مع إمكانية التبديل لأنمياتي المتابعة
  const [viewMode, setViewMode] = useState<ViewMode>('airing_now');
  const [scheduleDisplay, setScheduleDisplay] = useState<ScheduleDisplayMode>('cards_grid');
  const [tab, setTab] = useState<Tab>('all');
  const [mySearchFilter, setMySearchFilter] = useState('');

  // استدعاء الخطاف المطور لجدول الموسم والبث
  const seasonal = useSeasonalAiring();

  // خيارات التحكم في عرض أكثر / عرض أقل للمواسم وجدول البث
  const INITIAL_SCHEDULE_LIMIT = 12;
  const [isScheduleExpanded, setIsScheduleExpanded] = useState(false);

  const INITIAL_MY_SEASONS_LIMIT = 9;
  const [isMySeasonsExpanded, setIsMySeasonsExpanded] = useState(false);

  const [expandedWeeklyDays, setExpandedWeeklyDays] = useState<Record<number, boolean>>({});
  const [isManualExpanded, setIsManualExpanded] = useState(false);

  const toggleDayExpanded = (dayId: number) => {
    setExpandedWeeklyDays(prev => ({ ...prev, [dayId]: !prev[dayId] }));
  };

  // حالة شريط البحث الفوري المدمج لإضافة أي أنمي
  const [instantQuery, setInstantQuery] = useState('');
  const [instantResults, setInstantResults] = useState<CleanSearchResult[]>([]);
  const [isSearchingInstant, setIsSearchingInstant] = useState(false);
  const [instantError, setInstantError] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Set<string | number>>(new Set());
  const instantSearchRef = useRef<HTMLDivElement>(null);

  // إغلاق قائمة البحث الفوري بالضغط بالخارج أو Esc
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (instantSearchRef.current && !instantSearchRef.current.contains(e.target as Node)) {
        setInstantResults([]);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setInstantResults([]);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // تنفيذ البحث الفوري المدمج مع تقليل الضغط (Debounce)
  useEffect(() => {
    const trimmed = instantQuery.trim();
    if (trimmed.length < 2) {
      setInstantResults([]);
      setIsSearchingInstant(false);
      return;
    }

    const controller = new AbortController();
    setIsSearchingInstant(true);
    setInstantError(null);

    const timer = setTimeout(async () => {
      try {
        const results = await searchCleanAnime(trimmed, 8, controller.signal);
        setInstantResults(results);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setInstantError('تعذر جلب نتائج البحث');
        }
      } finally {
        setIsSearchingInstant(false);
      }
    }, 320);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [instantQuery]);

  // إضافة سريعة لأنمي من نتائج البحث الفوري
  const handleQuickAdd = useCallback((result: CleanSearchResult) => {
    if (!onAddAnime) return;
    const cat = mapGenresToCategory(result.genres);
    const item: NewAnime = {
      name: result.titleRomaji || result.titleEn,
      nameEn: result.titleEn || result.titleRomaji,
      status: 'watching',
      category: cat,
      rating: null,
      globalRating: result.averageScore ? Math.round(result.averageScore) / 10 : null,
      episodes: result.episodes || 0,
      watchedEps: 0,
      synopsis: result.synopsis || '',
      imageUrl: result.coverImage,
      anilistId: typeof result.id === 'number' ? result.id : null,
      malId: result.idMal ?? null,
    };

    onAddAnime(item);
    setAddedIds(prev => new Set([...prev, result.id]));
  }, [onAddAnime]);

  // التحقق مما إذا كان الأنمي موجوداً مسبقاً في قائمة المستخدم
  const isAnimeInUserList = useCallback((titleEn: string, titleRomaji?: string, anilistId?: number | string | null) => {
    const q1 = normalizeTitle(titleEn);
    const q2 = titleRomaji ? normalizeTitle(titleRomaji) : '';
    return animeList.some(a => {
      if (typeof anilistId === 'number' && a.anilistId && a.anilistId === anilistId) return true;
      const n1 = normalizeTitle(a.name);
      const n2 = normalizeTitle(a.nameEn);
      return (q1 && (n1 === q1 || n2 === q1)) || (q2 && (n1 === q2 || n2 === q2));
    });
  }, [animeList]);

  // تصفية أنميات المستخدم المفحوصة في التبويب الأول (سابق عهدها النظيف)
  const checked = useMemo(() => {
    return animeList
      .filter(a => a.seasonInfo)
      .sort((a, b) => KIND_ORDER.indexOf(a.seasonInfo!.kind) - KIND_ORDER.indexOf(b.seasonInfo!.kind));
  }, [animeList]);

  const counts = useMemo(() => {
    const res: Record<Tab, number> = { all: checked.length, airing: 0, upcoming: 0, announced: 0, hiatus: 0 };
    checked.forEach(a => {
      const k = a.seasonInfo!.kind as Exclude<Tab, 'all'>;
      if (res[k] !== undefined) res[k]++;
    });
    return res;
  }, [checked]);

  const filteredMyAnime = useMemo(() => {
    let list = tab === 'all' ? checked : checked.filter(a => a.seasonInfo!.kind === tab);
    if (mySearchFilter.trim()) {
      const q = mySearchFilter.toLowerCase();
      list = list.filter(a =>
        a.name.toLowerCase().includes(q) ||
        a.nameEn.toLowerCase().includes(q) ||
        (a.seasonInfo?.title || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [checked, tab, mySearchFilter]);

  // الأنميات غير المفحوصة ولكن لديها تاريخ إصدار يدوي
  const manualOnly = useMemo(() => {
    return animeList.filter(a => !a.seasonInfo && a.nextRelease && a.nextRelease.date);
  }, [animeList]);

  const fullRun = progress.running && progress.total > 1;
  const percent = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  // خيار تصفية جدول البث لعرض الأعمال المعروضة من قائمة المستخدم المتابعة فقط
  const [onlyMyTracked, setOnlyMyTracked] = useState(false);

  // التحقق والتطابق الذكي بين أي عمل في جدول البث وقائمة أنميات المستخدم المتابعة
  const findInUserList = useCallback(
    (item: AiringMediaItem): AnimeItem | undefined => {
      const q1 = normalizeTitle(item.titleEn);
      const q2 = normalizeTitle(item.titleRomaji);
      return animeList.find(a => {
        if (typeof item.id === 'number' && a.anilistId && a.anilistId === item.id) return true;
        if (item.idMal && a.malId && a.malId === item.idMal) return true;
        const n1 = normalizeTitle(a.name);
        const n2 = normalizeTitle(a.nameEn);
        return (q1 && (n1 === q1 || n2 === q1)) || (q2 && (n1 === q2 || n2 === q2));
      });
    },
    [animeList]
  );

  // عدد الأعمال المعروضة في الموسم والموجودة بالفعل في قائمة المستخدم المتابعة
  const myTrackedAiringCount = useMemo(() => {
    return seasonal.items.filter(it => !!findInUserList(it)).length;
  }, [seasonal.items, findInUserList]);

  // قائمة الأعمال المعروضة بعد تطبيق فلتر "المعروض من قائمتي المتابعة فقط"
  const activeScheduleItems = useMemo(() => {
    if (!onlyMyTracked) return seasonal.items;
    return seasonal.items.filter(it => !!findInUserList(it));
  }, [seasonal.items, onlyMyTracked, findInUserList]);

  // توزيع الأنميات الأسبوعية حسب الأيام (السبت إلى الجمعة)
  const groupedWeeklyItems = useMemo(() => {
    const groups: Array<{ day: (typeof WEEK_DAYS)[number]; items: AiringMediaItem[] }> = [];
    WEEK_DAYS.forEach(day => {
      const itemsForDay = activeScheduleItems.filter(it => {
        if (!it.airingAt) return false;
        return new Date(it.airingAt * 1000).getDay() === day.id;
      });
      if (itemsForDay.length > 0) {
        groups.push({ day, items: itemsForDay });
      }
    });
    return groups;
  }, [activeScheduleItems]);

  return (
    <section className="mt-8 px-4 sm:px-6 max-w-7xl mx-auto">
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xl backdrop-blur-sm space-y-6">
        
        {/* ═══════════════ الترويسة الرئيسية والتبديل بين الأوضاع ═══════════════ */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-sky-500/10 border border-sky-500/20 rounded-xl text-sky-400">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-100 flex items-center gap-2">
                <span>متتبع المواسم وجدول البث</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                متابعة مواعيد البث المباشر للأنميات المعروضة وتحديثات مواسم أعمالك مع إمكانية الإضافة بالبحث
              </p>
            </div>
          </div>

          {/* التبديل النظيف بين جدول البث وأنمياتي المتابعة */}
          <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 shrink-0 self-start md:self-auto">
            <button
              onClick={() => setViewMode('airing_now')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                viewMode === 'airing_now'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-emerald-400" />
              <span>جدول البث والمواسم</span>
              {seasonal.allItemsCount > 0 && (
                <span className="text-[10px] bg-slate-900 px-1.5 py-0.5 rounded font-mono">
                  {seasonal.allItemsCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setViewMode('my_seasons')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                viewMode === 'my_seasons'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>أنمياتي المتابعة</span>
              {checked.length > 0 && (
                <span className="text-[10px] bg-slate-900 px-1.5 py-0.5 rounded font-mono">
                  {checked.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* ═══════════════ الوضع الأول: جدول البث والمواسم (Airing & Broadcast Schedule) ═══════════════ */}
        {viewMode === 'airing_now' && (
          <div className="space-y-6">

            {/* 1) شريط البحث المدمج السريع لإضافة أي أنمي فوراً */}
            <div ref={instantSearchRef} className="relative bg-slate-950/90 border border-slate-800 rounded-xl p-3 shadow-inner">
              <div className="flex items-center gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={instantQuery}
                    onChange={e => setInstantQuery(e.target.value)}
                    placeholder="ابحث عن أي أنمي لإضافته فوراً إلى قائمتك (مثال: The Ramparts of Ice, Solo Leveling, Bleach)..."
                    className="w-full bg-slate-900 border border-slate-700/80 rounded-lg pr-10 pl-9 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-500 transition-colors"
                  />
                  {instantQuery && (
                    <button
                      onClick={() => {
                        setInstantQuery('');
                        setInstantResults([]);
                      }}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {isSearchingInstant && (
                  <div className="flex items-center gap-1.5 text-xs text-sky-400 font-medium whitespace-nowrap">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span className="hidden sm:inline">جارٍ البحث…</span>
                  </div>
                )}
              </div>

              {/* قائمة النتائج السريعة المنسدلة */}
              {instantResults.length > 0 && (
                <div className="absolute top-full right-0 left-0 mt-2 z-50 bg-slate-950 border border-slate-800 rounded-xl shadow-2xl max-h-96 overflow-y-auto divide-y divide-slate-800/80 p-1">
                  <div className="p-2 text-[11px] font-medium text-slate-400 flex items-center justify-between bg-slate-900/60 rounded-t-lg">
                    <span>نتائج البحث المباشر ({instantResults.length}) — انقر للإضافة فوراً:</span>
                    <button
                      onClick={() => setInstantResults([])}
                      className="text-slate-500 hover:text-slate-300 cursor-pointer"
                    >
                      إغلاق ✕
                    </button>
                  </div>
                  {instantResults.map(res => {
                    const alreadyInList = isAnimeInUserList(res.titleEn, res.titleRomaji, res.id) || addedIds.has(res.id);
                    return (
                      <div
                        key={`instant-${res.source}-${res.id}`}
                        className="p-3 flex items-center justify-between gap-3 hover:bg-slate-900/60 transition-colors rounded-lg"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {res.coverImage ? (
                            <img
                              src={res.coverImage}
                              alt={res.titleEn}
                              referrerPolicy="no-referrer"
                              className="w-10 h-14 object-cover rounded-md border border-slate-800 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-14 bg-slate-800 rounded-md flex items-center justify-center text-xs text-slate-500 shrink-0">
                              أنمي
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100 truncate">
                              {res.titleEn || res.titleRomaji}
                            </div>
                            {res.titleRomaji && res.titleRomaji !== res.titleEn && (
                              <div className="text-[11px] text-slate-400 truncate">
                                {res.titleRomaji}
                              </div>
                            )}
                            <div className="text-[10px] text-slate-500 flex items-center gap-1.5 mt-0.5 flex-wrap">
                              <span>{res.format || 'TV'}</span>
                              <span aria-hidden="true">·</span>
                              <span>{res.year ? `${res.year}` : 'الموسم الحالي'}</span>
                              {res.episodes && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{res.episodes} حلقة</span>
                                </>
                              )}
                              {res.averageScore && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-400">★ {(res.averageScore / 10).toFixed(1)}</span>
                                </>
                              )}
                              {res.genres.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-slate-400">{res.genres.slice(0, 2).join(' / ')}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {alreadyInList ? (
                            <div className="flex items-center gap-1 text-[11px] text-emerald-400 bg-emerald-950/40 border border-emerald-800/60 px-2.5 py-1.5 rounded-lg">
                              <Check className="w-3.5 h-3.5" />
                              <span>في قائمتك</span>
                            </div>
                          ) : (
                            <button
                              onClick={() => handleQuickAdd(res)}
                              className="flex items-center gap-1 text-xs bg-sky-600 hover:bg-sky-500 text-white font-medium px-3 py-1.5 rounded-lg transition-all cursor-pointer shadow-sm"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>إضافة للمتابعة</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2) شريط أيام الأسبوع والتحكم في العرض */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs font-semibold text-slate-300 flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-sky-400" />
                  <span>جدول البث الأسبوعي حسب الأيام:</span>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                  {/* زر الفلترة للأعمال المتابعة فقط */}
                  <button
                    type="button"
                    onClick={() => setOnlyMyTracked(!onlyMyTracked)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      onlyMyTracked
                        ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30 ring-1 ring-purple-400'
                        : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <Bookmark className={`w-3.5 h-3.5 ${onlyMyTracked ? 'text-white' : 'text-purple-400'}`} />
                    <span>المعروض من قائمتي المتابعة</span>
                    <span className="text-[10px] bg-slate-900 px-1.5 py-0.5 rounded font-mono text-purple-200">
                      {myTrackedAiringCount}
                    </span>
                  </button>

                  {/* نمط العرض: جدول أسبوعي أو شبكة بطاقات */}
                  <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                    <button
                      onClick={() => setScheduleDisplay('cards_grid')}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        scheduleDisplay === 'cards_grid' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>شبكة البطاقات</span>
                    </button>
                    <button
                      onClick={() => setScheduleDisplay('weekly_grouped')}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        scheduleDisplay === 'weekly_grouped' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <CalendarDays className="w-3.5 h-3.5" />
                      <span>جدول الأسبوع</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* أزرار أيام الأسبوع السبعة */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-thin">
                <button
                  onClick={() => seasonal.setSelectedDay('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    seasonal.selectedDay === 'all'
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                  }`}
                >
                  كل الأيام ({seasonal.allItemsCount})
                </button>
                {WEEK_DAYS.map(day => {
                  const count = seasonal.dayCounts[day.id] || 0;
                  const isSelected = seasonal.selectedDay === day.id;
                  return (
                    <button
                      key={`day-${day.id}`}
                      onClick={() => seasonal.setSelectedDay(isSelected ? 'all' : day.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                      }`}
                    >
                      <span>{day.label}</span>
                      {count > 0 && (
                        <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${isSelected ? 'bg-sky-800 text-white' : 'bg-slate-800 text-slate-400'}`}>
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3) شريط تصفية التصنيفات (طبيعي ومتوازن يشمل رومانسي، أكشن، دراما، إلخ) */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
              <span className="text-slate-500 text-[11px] whitespace-nowrap">التصنيف:</span>
              <button
                onClick={() => seasonal.setSelectedGenre('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] whitespace-nowrap font-medium transition-colors cursor-pointer ${
                  seasonal.selectedGenre === 'all'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                الكل
              </button>
              {seasonal.availableGenres.slice(0, 12).map(genre => {
                const meta = GENRE_METAS[genre];
                const isSelected = seasonal.selectedGenre.toLowerCase() === genre.toLowerCase();
                return (
                  <button
                    key={genre}
                    onClick={() => seasonal.setSelectedGenre(isSelected ? 'all' : genre)}
                    className={`px-2.5 py-1 rounded-md text-[11px] whitespace-nowrap font-medium transition-colors cursor-pointer flex items-center gap-1 ${
                      isSelected
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                    }`}
                  >
                    <span>{meta?.icon || '•'}</span>
                    <span>{meta?.ar ? meta.ar : genre}</span>
                  </button>
                );
              })}
            </div>

            {/* 4) حالة التحميل */}
            {seasonal.loading && seasonal.items.length === 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 py-4">
                {[...Array(8)].map((_, i) => (
                  <div key={`skel-${i}`} className="bg-slate-950/60 border border-slate-800/60 rounded-xl p-3 animate-pulse space-y-3">
                    <div className="h-36 bg-slate-800/50 rounded-lg" />
                    <div className="h-3 bg-slate-800/60 rounded w-3/4" />
                    <div className="h-2 bg-slate-800/40 rounded w-1/2" />
                  </div>
                ))}
              </div>
            )}

            {/* 5) رسالة الخطأ */}
            {seasonal.error && (
              <div className="text-xs text-rose-300 bg-rose-950/30 border border-rose-900/40 rounded-lg p-3">
                ⚠️ {seasonal.error}
              </div>
            )}

            {/* 6) عرض الأنميات: حسب النمط المختار */}
            {!seasonal.loading && activeScheduleItems.length === 0 ? (
              <div className="p-8 text-center bg-slate-950/40 border border-slate-800/80 rounded-xl space-y-3">
                <div className="text-3xl">🔍</div>
                <h4 className="text-sm font-semibold text-slate-200">
                  {onlyMyTracked
                    ? 'لا توجد أعمال معروضة من قائمتك المتابعة في هذا اليوم'
                    : 'لم يتم العثور على أعمال مطابقة'}
                </h4>
                <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  {onlyMyTracked
                    ? 'يمكنك اختيار "كل الأيام" لعرض كافة أعمال قائمتك المعروضة على مدار الأسبوع، أو التبديل لعرض كافة أعمال البث.'
                    : 'جرب تغيير اليوم أو إزالة فلتر التصنيف لعرض أعمال الموسم الأخرى.'}
                </p>
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                  {onlyMyTracked && (
                    <button
                      onClick={() => setOnlyMyTracked(false)}
                      className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 rounded-lg cursor-pointer transition-colors"
                    >
                      عرض كافة أعمال البث ({seasonal.allItemsCount})
                    </button>
                  )}
                  {seasonal.selectedDay !== 'all' && (
                    <button
                      onClick={() => seasonal.setSelectedDay('all')}
                      className="px-3.5 py-1.5 bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white rounded-lg cursor-pointer transition-colors shadow-sm"
                    >
                      عرض كل أيام الأسبوع
                    </button>
                  )}
                </div>
              </div>
            ) : scheduleDisplay === 'weekly_grouped' && seasonal.selectedDay === 'all' ? (
              /* العرض المجمع حسب أيام الأسبوع مع خيار عرض أكثر وعرض أقل لكل يوم */
              <div className="space-y-6">
                {groupedWeeklyItems.map(({ day, items }) => {
                  const isDayExpanded = !!expandedWeeklyDays[day.id];
                  const displayedDayItems = isDayExpanded ? items : items.slice(0, 4);
                  return (
                    <div key={`group-${day.id}`} className="space-y-2.5 bg-slate-950/30 p-3 rounded-xl border border-slate-800/60">
                      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-sky-400">{day.label}</span>
                          <span className="text-[11px] text-slate-500 font-mono">({items.length} عمل)</span>
                        </div>
                        {items.length > 4 && (
                          <button
                            type="button"
                            onClick={() => toggleDayExpanded(day.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300 transition-colors cursor-pointer bg-slate-900 px-2.5 py-1 rounded-md border border-slate-800"
                          >
                            {isDayExpanded ? (
                              <>
                                <ChevronUp className="w-3 h-3" />
                                <span>عرض أقل لهذا اليوم</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3 h-3" />
                                <span>عرض المزيد (+{items.length - 4} أعمال)</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                        {displayedDayItems.map(item => (
                          <LiveAiringCard
                            key={`weekly-${item.source}-${item.id}`}
                            item={item}
                            userAnimeList={animeList}
                            onAddAnime={onAddAnime}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* العرض الشبكي القياسي للبطاقات مع خيار عرض أكثر وعرض أقل */
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {(isScheduleExpanded ? activeScheduleItems : activeScheduleItems.slice(0, INITIAL_SCHEDULE_LIMIT)).map(item => (
                    <LiveAiringCard
                      key={`airing-${item.source}-${item.id}`}
                      item={item}
                      userAnimeList={animeList}
                      onAddAnime={onAddAnime}
                    />
                  ))}
                </div>

                {activeScheduleItems.length > INITIAL_SCHEDULE_LIMIT && (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-800/80 bg-slate-950/50 p-3 rounded-xl">
                    <span className="text-xs text-slate-400 font-medium">
                      يتم عرض {isScheduleExpanded ? activeScheduleItems.length : Math.min(INITIAL_SCHEDULE_LIMIT, activeScheduleItems.length)} من أصل {activeScheduleItems.length} عمل {onlyMyTracked ? 'من قائمتك المتابعة' : 'في جدول البث'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsScheduleExpanded(!isScheduleExpanded)}
                      className="flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700/80 rounded-xl text-xs font-semibold text-sky-400 hover:text-sky-300 transition-all cursor-pointer shadow-sm active:scale-95"
                    >
                      {isScheduleExpanded ? (
                        <>
                          <ChevronUp className="w-4 h-4" />
                          <span>عرض أقل لجدول البث (إظهار {INITIAL_SCHEDULE_LIMIT} عملاً فقط)</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-4 h-4" />
                          <span>عرض المزيد من جدول البث (+{activeScheduleItems.length - INITIAL_SCHEDULE_LIMIT} عمل آخر)</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ═══════════════ الوضع الثاني: أنمياتي المتابعة (سابق عهدها النظيف) ═══════════════ */}
        {viewMode === 'my_seasons' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-400">
                فحص تحديثات مواسم أعمالك المسجلة • آخر فحص: {timeAgo(lastCheckedAt)}
              </div>

              {fullRun ? (
                <button
                  onClick={onCancel}
                  className="flex items-center justify-center gap-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-2 rounded-lg border border-slate-700 transition-all cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  إيقاف الفحص
                </button>
              ) : (
                <button
                  onClick={onCheckAll}
                  disabled={progress.running}
                  className="flex items-center justify-center gap-1.5 text-xs bg-sky-600 hover:bg-sky-500 text-white px-3 py-2 rounded-lg transition-all disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${progress.running ? 'animate-spin' : ''}`} />
                  فحص كل أعمالي الآن
                </button>
              )}
            </div>

            {/* شريط التقدم */}
            {fullRun && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400 font-mono">
                  <span>جارٍ الفحص… {progress.done} / {progress.total}</span>
                  <span>{percent}%</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-sky-500 transition-all duration-500" style={{ width: `${percent}%` }} />
                </div>
              </div>
            )}

            {progress.error && !progress.running && (
              <div className="text-xs text-rose-300 bg-rose-950/30 border border-rose-900/40 rounded px-2.5 py-1.5">
                ⚠️ {progress.error}
              </div>
            )}

            {/* تبويبات الفلترة النظيفة لأنميات المتابعة */}
            {checked.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <TabButton active={tab === 'all'} onClick={() => setTab('all')} color="#94a3b8">
                    الكل ({checked.length})
                  </TabButton>
                  {(Object.keys(TAB_META) as Array<Exclude<Tab, 'all'>>).map(k =>
                    counts[k] > 0 ? (
                      <TabButton key={k} active={tab === k} onClick={() => setTab(k)} color={TAB_META[k].color}>
                        {TAB_META[k].icon}
                        <span>{KIND_LABELS[k]}</span>
                        <span>({counts[k]})</span>
                      </TabButton>
                    ) : null
                  )}
                </div>

                {/* حقل بحث محلي داخل قائمة المتابعة */}
                <div className="relative w-full sm:w-48">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={mySearchFilter}
                    onChange={e => setMySearchFilter(e.target.value)}
                    placeholder="تصفية بالاسم…"
                    className="w-full bg-slate-950 border border-slate-800 rounded-md pr-8 pl-6 py-1 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-sky-500"
                  />
                  {mySearchFilter && (
                    <button
                      onClick={() => setMySearchFilter('')}
                      className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* شبكة بطاقات الأنميات المفحوصة مع خيار عرض أكثر وعرض أقل */}
            {filteredMyAnime.length > 0 ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(isMySeasonsExpanded ? filteredMyAnime : filteredMyAnime.slice(0, INITIAL_MY_SEASONS_LIMIT)).map(anime => (
                    <SeasonCard key={`season-${anime.id}`} anime={anime} />
                  ))}
                </div>

                {filteredMyAnime.length > INITIAL_MY_SEASONS_LIMIT && (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-800/80 bg-slate-950/50 p-3 rounded-xl">
                    <span className="text-xs text-slate-400 font-medium">
                      يتم عرض {isMySeasonsExpanded ? filteredMyAnime.length : Math.min(INITIAL_MY_SEASONS_LIMIT, filteredMyAnime.length)} من أصل {filteredMyAnime.length} عمل في متتبع المواسم
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsMySeasonsExpanded(!isMySeasonsExpanded)}
                      className="flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700/80 rounded-xl text-xs font-semibold text-sky-400 hover:text-sky-300 transition-all cursor-pointer shadow-sm active:scale-95"
                    >
                      {isMySeasonsExpanded ? (
                        <>
                          <ChevronUp className="w-4 h-4" />
                          <span>عرض أقل لمتتبع المواسم (إظهار {INITIAL_MY_SEASONS_LIMIT} أعمال فقط)</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-4 h-4" />
                          <span>عرض المزيد من متتبع المواسم (+{filteredMyAnime.length - INITIAL_MY_SEASONS_LIMIT} عمل آخر)</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            ) : checked.length > 0 ? (
              <div className="text-xs text-slate-500 text-center py-6 bg-slate-950/40 rounded-xl">
                لا توجد أعمال مطابقة في هذا التبويب
              </div>
            ) : (
              <div className="text-xs text-slate-500 text-center py-8 bg-slate-950/40 rounded-xl">
                اضغط على زر &quot;فحص كل أعمالي الآن&quot; للتحقق من المواسم الجديدة لكافة الأنميات في سجلك
              </div>
            )}

            {/* بطاقات الإدخال اليدوي التي لم تُفحص بعد مع خيار عرض أكثر وعرض أقل */}
            {manualOnly.length > 0 && (
              <div className="pt-4 border-t border-slate-800/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] text-slate-400 font-semibold">
                    مواعيد مسجلة يدوياً في السجل ({manualOnly.length})
                  </div>
                  {manualOnly.length > 6 && (
                    <button
                      type="button"
                      onClick={() => setIsManualExpanded(!isManualExpanded)}
                      className="text-[11px] text-sky-400 hover:text-sky-300 font-medium flex items-center gap-1 cursor-pointer bg-slate-900/80 px-2.5 py-1 rounded-md border border-slate-800"
                    >
                      {isManualExpanded ? (
                        <>
                          <ChevronUp className="w-3 h-3" />
                          <span>عرض أقل</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3 h-3" />
                          <span>عرض الكل (+{manualOnly.length - 6} إضافي)</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {(isManualExpanded ? manualOnly : manualOnly.slice(0, 6)).map(anime => (
                    <div
                      key={`manual-${anime.id}`}
                      className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80 text-xs"
                    >
                      <div className="font-bold text-slate-200 truncate">{anime.name}</div>
                      <div className="text-[11px] text-purple-300 mt-1 line-clamp-1">
                        {anime.nextRelease?.type}: {anime.nextRelease?.title}
                      </div>
                      <div className="text-[10px] text-amber-300 font-mono mt-1.5 bg-amber-500/10 px-2 py-0.5 rounded inline-block">
                        📅 {anime.nextRelease?.date}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

      </div>
    </section>
  );
};

const TabButton: React.FC<{ active: boolean; onClick: () => void; color: string; children: React.ReactNode }> = ({
  active,
  onClick,
  color,
  children,
}) => (
  <button
    onClick={onClick}
    className="flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-md border transition-all cursor-pointer font-medium"
    style={{
      color: active ? '#0f172a' : color,
      background: active ? color : 'transparent',
      borderColor: `${color}66`,
    }}
  >
    {children}
  </button>
);

const SeasonCard: React.FC<{ anime: AnimeItem }> = ({ anime }) => {
  const info = anime.seasonInfo!;
  const meta = TAB_META[info.kind as Exclude<Tab, 'all'>];
  const days = info.kind === 'upcoming' ? daysUntil(info.date) : null;
  const nextEpDate =
    info.nextAiringAt ? formatArabicDate(new Date(info.nextAiringAt * 1000).toISOString().slice(0, 10)) : null;
  const fmt = (info.format && FORMAT_LABELS[info.format]) || 'جزء جديد';

  return (
    <div
      className="bg-slate-950/80 p-3 rounded-l-lg shadow-md border-y border-l border-slate-800/60 border-r-4 hover:bg-slate-900/80 transition-all"
      style={{ borderRightColor: meta?.color }}
      title={describeSeasonInfo(info)}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-bold text-slate-100 truncate">
          {anime.name}
        </div>
        {info.siteUrl && (
          <a
            href={info.siteUrl}
            target="_blank"
            rel="noreferrer"
            className="text-slate-500 hover:text-sky-400 shrink-0"
            title="فتح في AniList"
          >
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      <div className="text-[11px] mt-1 flex items-center gap-1" style={{ color: meta?.color }}>
        {meta?.icon}
        <span>{KIND_LABELS[info.kind]}</span>
        <span className="text-slate-500">• {info.isSelf ? 'العمل نفسه' : fmt}</span>
      </div>

      {!info.isSelf && info.title && <div className="text-[11px] text-purple-300 mt-1 line-clamp-2">{info.title}</div>}

      <div className="text-[10px] text-amber-300 font-mono mt-2 bg-amber-500/10 px-2 py-0.5 rounded inline-block">
        {info.kind === 'airing' && (info.nextEpisode ? `📺 الحلقة ${info.nextEpisode} — ${nextEpDate}` : '📺 يُعرض الآن')}
        {info.kind === 'upcoming' && `📅 ${formatArabicDate(info.date)}${days !== null && days > 0 ? ` • بعد ${days} يوم` : ''}`}
        {info.kind === 'announced' && `🛠 ${info.date ? `متوقع ${info.date.slice(0, 4)}` : 'بدون موعد بعد'}`}
        {info.kind === 'hiatus' && '⏸ متوقف مؤقتاً'}
      </div>
    </div>
  );
};

/**
 * بطاقة عرض الأنمي المعروض في الموسم مع مؤقت الحلقات وزر الإضافة السريع
 */
const LiveAiringCard: React.FC<{
  item: AiringMediaItem;
  userAnimeList: AnimeItem[];
  onAddAnime?: (anime: NewAnime) => void;
}> = ({ item, userAnimeList, onAddAnime }) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [imageError, setImageError] = useState(false);

  // التحقق مما إذا كان العمل مضافاً مسبقاً في سجل المستخدم
  const existing = useMemo(() => {
    const q1 = normalizeTitle(item.titleEn);
    const q2 = normalizeTitle(item.titleRomaji);
    return userAnimeList.find(a => {
      if (typeof item.id === 'number' && a.anilistId && a.anilistId === item.id) return true;
      if (item.idMal && a.malId && a.malId === item.idMal) return true;
      const n1 = normalizeTitle(a.name);
      const n2 = normalizeTitle(a.nameEn);
      return (q1 && (n1 === q1 || n2 === q1)) || (q2 && (n1 === q2 || n2 === q2));
    });
  }, [userAnimeList, item]);

  const handleAdd = (targetCategory: AnimeCategory) => {
    if (!onAddAnime) return;

    const newAnime: NewAnime = {
      name: item.titleEn || item.titleRomaji,
      nameEn: item.titleRomaji || item.titleEn,
      status: targetCategory === 'watchlater' ? 'watchlater' : 'watching',
      category: targetCategory,
      rating: null,
      globalRating: item.averageScore ? Math.round(item.averageScore) / 10 : null,
      episodes: item.episodes || 0,
      watchedEps: 0,
      synopsis: item.synopsis || '',
      imageUrl: item.coverImage,
      anilistId: typeof item.id === 'number' ? item.id : null,
      malId: item.idMal ?? null,
    };

    onAddAnime(newAnime);
    setIsMenuOpen(false);
  };

  const countdown = formatAiringCountdown(item.timeUntilAiring, item.airingAt);
  const statusMeta = existing ? (STATUSES[existing.status] || STATUSES.watchlater) : null;

  return (
    <div className="group relative bg-slate-950/80 border border-slate-800/80 rounded-xl overflow-hidden hover:border-slate-700/80 transition-all flex flex-col justify-between shadow-md">
      <div>
        {/* بوستر العمل مع تدرج حماية القراءة */}
        <div className="relative aspect-[16/10] bg-slate-900 overflow-hidden">
          {item.coverImage && !imageError ? (
            <img
              src={item.coverImage}
              alt={item.titleEn}
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-slate-900 text-slate-600 text-xs">
              لا توجد صورة
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent" />

          {/* شارة بارزة: في متابعتي مع عداد الحلقات على البطاقة */}
          {existing && (
            <div className="absolute top-2 right-2 flex items-center gap-1.5 bg-slate-950/90 text-purple-200 border border-purple-500/50 px-2 py-0.5 rounded-lg backdrop-blur-md shadow-lg text-[10px] font-semibold z-10">
              <Bookmark className="w-3 h-3 text-purple-400 fill-purple-400" />
              <span>في متابعتي:</span>
              <span className="font-mono tabular-nums text-white">
                {existing.watchedEps || 0} / {existing.episodes || '?'} حلقة
              </span>
            </div>
          )}

          {/* التقييم والصيغة */}
          <div className="absolute top-2 left-2 flex items-center gap-1">
            {item.averageScore && (
              <span className="text-[10px] font-mono font-semibold bg-slate-950/80 text-amber-400 px-1.5 py-0.5 rounded backdrop-blur-sm border border-amber-500/20">
                ★ {(item.averageScore / 10).toFixed(1)}
              </span>
            )}
            <span className="text-[10px] font-mono bg-slate-950/80 text-slate-300 px-1.5 py-0.5 rounded backdrop-blur-sm border border-slate-800">
              {item.format || 'TV'}
            </span>
          </div>

          {/* مؤقت الحلقة القادمة أو وقت العرض */}
          <div className="absolute bottom-2 right-2 left-2">
            <div
              className={`text-[10px] font-mono px-2 py-0.5 rounded backdrop-blur-sm border truncate ${
                countdown.isToday
                  ? 'bg-emerald-950/90 text-emerald-300 border-emerald-600/50'
                  : 'bg-slate-950/80 text-sky-300 border-sky-500/30'
              }`}
            >
              {item.nextEpisode ? `حلقة ${item.nextEpisode}: ${countdown.text}` : countdown.text}
            </div>
          </div>
        </div>

        {/* معلومات العمل */}
        <div className="p-3 space-y-1.5">
          <h4
            className="text-xs font-bold text-slate-100 line-clamp-1 group-hover:text-sky-300 transition-colors"
            title={item.titleEn}
          >
            {item.titleEn}
          </h4>

          {item.titleRomaji && item.titleRomaji !== item.titleEn && (
            <p className="text-[11px] text-slate-400 truncate" title={item.titleRomaji}>
              {item.titleRomaji}
            </p>
          )}

          {/* وسوم التصنيف النصية النظيفة دون أشكال كبسولات مبالغ فيها */}
          <div className="text-[10px] text-slate-400 flex items-center gap-1 flex-wrap pt-0.5">
            {item.genres.slice(0, 3).map((g, idx) => (
              <React.Fragment key={g}>
                {idx > 0 && <span className="text-slate-600" aria-hidden="true">·</span>}
                <span className={g.toLowerCase() === 'romance' ? 'text-rose-300 font-medium' : ''}>
                  {GENRE_METAS[g]?.ar || g}
                </span>
              </React.Fragment>
            ))}
          </div>

          {item.synopsis && (
            <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed pt-1">
              {item.synopsis}
            </p>
          )}

          {/* توافق تقدم المشاهدة مع السجل */}
          {existing && (
            <div className="p-2 rounded-lg bg-purple-950/40 border border-purple-800/40 text-[11px] space-y-1.5 mt-2">
              <div className="flex items-center justify-between text-purple-200">
                <span className="flex items-center gap-1 font-medium">
                  <Bookmark className="w-3 h-3 text-purple-400 fill-purple-400/30" />
                  <span>في قائمتك: {statusMeta?.label || existing.status}</span>
                </span>
                <span className="font-mono tabular-nums font-bold text-white text-[10px]">
                  {existing.watchedEps || 0} / {existing.episodes || '?'} حلقة
                </span>
              </div>
              {existing.episodes > 0 && (
                <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-purple-500 to-emerald-400 rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.round(((existing.watchedEps || 0) / existing.episodes) * 100))}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* زر الإضافة السريع أو شارة في متابعتك */}
      <div className="p-3 pt-0 border-t border-slate-800/60 mt-2">
        <div className="pt-2 flex items-center justify-between gap-2">
          {existing ? (
            <div className="flex items-center gap-1.5 text-[11px] text-purple-200 bg-purple-950/50 border border-purple-800/60 px-2.5 py-1.5 rounded-lg w-full justify-between">
              <div className="flex items-center gap-1.5 min-w-0">
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">في قائمتك ({statusMeta?.label || existing.status})</span>
              </div>
              <span className="font-mono tabular-nums text-white text-[10px] shrink-0 font-bold">
                {existing.watchedEps} / {existing.episodes} حلقة
              </span>
            </div>
          ) : (
            <div className="relative w-full">
              <div className="flex items-center rounded-lg overflow-hidden border border-sky-600/50 bg-sky-600 hover:bg-sky-500 transition-colors">
                <button
                  onClick={() => handleAdd(mapGenresToCategory(item.genres))}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة للمتابعة</span>
                </button>
                <button
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                  className="px-2 py-1.5 border-r border-sky-500/60 text-white hover:bg-sky-700/50 cursor-pointer"
                  title="تحديد التصنيف"
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
              </div>

              {/* قائمة اختيار التصنيف المخصص */}
              {isMenuOpen && (
                <div className="absolute bottom-full left-0 right-0 mb-1 z-30 bg-slate-900 border border-slate-700 rounded-lg shadow-xl py-1 text-xs">
                  <div className="px-2 py-1 text-[10px] text-slate-400 border-b border-slate-800">
                    اختر تصنيف الإضافة:
                  </div>
                  {(['action', 'romance', 'heavy', 'psychological', 'watchlater'] as AnimeCategory[]).map(cat => {
                    const cMeta = CATEGORY_COLORS[cat];
                    return (
                      <button
                        key={cat}
                        onClick={() => handleAdd(cat)}
                        className="w-full text-right px-2.5 py-1.5 hover:bg-slate-800 text-slate-200 flex items-center justify-between cursor-pointer"
                      >
                        <span>{cMeta.label}</span>
                        <span style={{ color: cMeta.hex }}>{cMeta.icon}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
