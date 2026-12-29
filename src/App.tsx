import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimeItem, AnimeCategory, AnimeStatus, JikanAnimeResult } from './types';
import { CATEGORY_COLORS, getCategoryMeta, inferGenreCategory, STATUSES } from './data/constants';
import { useAnimeLedger } from './hooks/useAnimeLedger';
import { useGoogleAuth } from './hooks/useGoogleAuth';
import { useSeasonChecker } from './hooks/useSeasonChecker';
import { useReleaseNotifications } from './hooks/useReleaseNotifications';
import { normalizeSearchText } from './lib/animeList';
import { searchJikanAnimeList } from './services/jikanApi';
import {
  buildStremioDiffFingerprint,
  buildStremioSyncDiff,
  fetchStremioWatched,
  resolveNewAnimeFromStremio,
  StremioNewAnimeProposal,
  StremioSyncDiff,
  StremioSyncProposal,
} from './services/stremioSync';

import { Header } from './components/Header';
import { AnalyticsSection } from './components/AnalyticsSection';
import { MediaTrackingSection } from './components/MediaTrackingSection';
import { PeakSection } from './components/PeakSection';
import { ControlsSection } from './components/ControlsSection';
import { AnimeCard } from './components/AnimeCard';
import { AddAnimeModal } from './components/AddAnimeModal';
import { QuickWatchModal } from './components/QuickWatchModal';
import {
  STREMIO_AUTH_KEY_STORAGE,
  STREMIO_DISMISSED_FP_STORAGE,
  StremioSyncCanvasModal,
} from './components/StremioSyncCanvasModal';
import { SmartChatWidget } from './components/SmartChatWidget';
import { OnlineSearchResults } from './components/OnlineSearchResults';
import { BackupSyncSection } from './components/BackupSyncSection';
import { PublicAuthGate } from './components/PublicAuthGate';
import { Loader2, Sparkles } from 'lucide-react';

export default function App() {
  const authToastRef = useRef<(msg: string) => void>(() => {});
  const onAuthToast = useCallback((msg: string) => authToastRef.current(msg), []);
  const googleAuth = useGoogleAuth(onAuthToast);
  const ledger = useAnimeLedger(googleAuth.user?.sub ?? null);
  const { animeList, toastMessage } = ledger;
  authToastRef.current = ledger.showToast;
  const seasons = useSeasonChecker(ledger.listRef, ledger.applySeasonResult, ledger.showToast);
  const notifications = useReleaseNotifications(animeList, ledger.showToast);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<AnimeCategory | 'all'>('all');
  const [selectedStatus, setSelectedStatus] = useState<AnimeStatus | 'all'>('all');
  const [sortBy, setSortBy] = useState<'default' | 'rating' | 'episodes' | 'name'>('default');
  const [viewMode, setViewMode] = useState<'cards' | 'compact'>('cards');
  const [isQuickWatchOpen, setIsQuickWatchOpen] = useState(false);
  const [isStremioModalOpen, setIsStremioModalOpen] = useState(false);
  const [stremioDiff, setStremioDiff] = useState<StremioSyncDiff | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [onlineSearchQuery, setOnlineSearchQuery] = useState('');
  const [onlineSearchResults, setOnlineSearchResults] = useState<JikanAnimeResult[]>([]);
  const [onlineSearchLoading, setOnlineSearchLoading] = useState(false);
  const [onlineSearchError, setOnlineSearchError] = useState<string | null>(null);

  // فحص تلقائي لمرة واحدة عند وجود جلسة Stremio نشطة، ويفتح لوحة المعاينة (Review Canvas) مرة واحدة فقط عند وجود تعديلات جديدة غير متجاهلة
  useEffect(() => {
    let cancelled = false;
    let savedKey = '';
    try {
      savedKey = localStorage.getItem(STREMIO_AUTH_KEY_STORAGE) || sessionStorage.getItem(STREMIO_AUTH_KEY_STORAGE) || '';
    } catch {
      return;
    }
    if (!savedKey) return;

    (async () => {
      try {
        const { items } = await fetchStremioWatched(savedKey);
        if (cancelled) return;
        const baseDiff = buildStremioSyncDiff(items, ledger.listRef.current);
        let finalDiff = baseDiff;

        if (baseDiff.unmatchedWatched.length > 0) {
          const verifiedNewAnime = await resolveNewAnimeFromStremio(
            baseDiff.unmatchedWatched,
            ledger.listRef.current
          );
          if (cancelled) return;
          const verifiedIds = new Set(verifiedNewAnime.map(n => n.stremioId));
          finalDiff = {
            ...baseDiff,
            newAnimeProposals: verifiedNewAnime,
            unmatchedWatched: baseDiff.unmatchedWatched.filter(u => !verifiedIds.has(u.id)),
          };
        }

        setStremioDiff(finalDiff);
        const totalPending = finalDiff.proposals.length + finalDiff.newAnimeProposals.length;
        if (totalPending > 0) {
          const fp = buildStremioDiffFingerprint(finalDiff);
          let lastDismissed = '';
          try {
            lastDismissed = localStorage.getItem(STREMIO_DISMISSED_FP_STORAGE) || sessionStorage.getItem(STREMIO_DISMISSED_FP_STORAGE) || '';
          } catch {
            // ignore
          }
          if (fp !== lastDismissed) {
            setIsStremioModalOpen(true);
          }
        }
      } catch {
        // Silent background check; user can re-authenticate from Stremio modal
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ledger.listRef]);

  const handleApplyStremioProposals = async (
    updates: StremioSyncProposal[],
    newAnimes: StremioNewAnimeProposal[]
  ) => {
    if (updates.length === 0 && newAnimes.length === 0) return;

    for (const p of updates) {
      ledger.updateEpisode(p.animeId, p.proposedWatched);
    }

    const addedIds: number[] = [];
    for (const item of newAnimes) {
      const created = await ledger.addAnime({
        name: item.nameEn,
        nameEn: item.nameEn,
        status: item.proposedStatus,
        category: item.proposedCategory,
        rating: null,
        globalRating: item.rating ?? null,
        episodes: item.totalEpisodes,
        mediaFormat: item.format ?? null,
        episodeMinutes: item.episodeMinutes ?? null,
        watchedEps: item.watchedEpisodes,
        synopsis: item.synopsis,
        episodeStopped:
          item.proposedStatus === 'done'
            ? null
            : `متوقف عند الحلقة ${item.watchedEpisodes}`,
        imageUrl: item.imageUrl || null,
        malId: item.malId ?? null,
        anilistId: item.anilistId,
        metadataSource: 'AniList',
      });
      if (created?.id) addedIds.push(created.id);
    }

    // فحص المواسم تلقائياً للأنميات الجديدة المضافة
    if (addedIds.length > 0) void seasons.checkIds(addedIds, { silent: true });

    const parts: string[] = [];
    if (updates.length > 0) parts.push(`تحديث ${updates.length}`);
    if (newAnimes.length > 0) parts.push(`إضافة ${newAnimes.length} أنمي جديد`);
    ledger.showToast(`✅ تم ${parts.join(' و')} من Stremio بنجاح!`);
  };

  const handleOnlineSearch = async () => {
    const query = searchQuery.trim();
    if (!query || onlineSearchLoading) return;
    setOnlineSearchQuery(query);
    setOnlineSearchLoading(true);
    setOnlineSearchError(null);
    setOnlineSearchResults([]);
    try {
      let results: JikanAnimeResult[] = [];
      try {
        const res = await fetch(`/api/anime/search?q=${encodeURIComponent(query)}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.results)) {
            results = data.results;
          }
        }
      } catch {
        // Fallback to direct browser API calls if proxy is unreachable
      }
      if (results.length === 0) {
        results = await searchJikanAnimeList(query);
      }
      setOnlineSearchResults(results);
      if (results.length === 0) {
        setOnlineSearchError('لم تُرجع AniList أو Jikan أو Kitsu نتائج. جرّب الاسم الإنجليزي أو الياباني أو أعد المحاولة بعد قليل.');
      }
    } catch {
      setOnlineSearchError('تعذر الوصول إلى مصادر البحث حالياً. تحقق من الاتصال ثم أعد المحاولة.');
    } finally {
      setOnlineSearchLoading(false);
    }
  };

  const addOnlineResult = async (item: JikanAnimeResult) => {
    const normName = normalizeSearchText(item.nameEn || item.nameAr);
    const exists = animeList.some(a =>
      (item.anilistId != null && a.anilistId === item.anilistId) ||
      (item.malId != null && a.malId === item.malId) ||
      (normName && [a.nameEn, a.name].some(name => normalizeSearchText(name) === normName))
    );
    if (exists) {
      ledger.showToast('هذا العمل موجود بالفعل في سجلك؛ لم تتم إضافة نسخة مكررة.');
      return;
    }
    const inferredCategory: AnimeCategory = inferGenreCategory(item.genres);
    const created = await ledger.addAnime({
      name: (item.nameAr || item.nameEn || onlineSearchQuery).trim(),
      nameEn: (item.nameEn || item.nameAr || onlineSearchQuery).trim(),
      status: 'watchlater',
      category: inferredCategory,
      rating: null,
      globalRating: item.rating ?? null,
      episodes: item.episodes > 0 ? item.episodes : 0,
      mediaFormat: item.format ?? null,
      episodeMinutes: item.episodeMinutes ?? null,
      watchedEps: 0,
      synopsis: item.synopsis || 'لا يتوفر وصف موثوق حالياً.',
      episodeStopped: null,
      imageUrl: item.imageUrl || null,
      malId: item.malId ?? null,
      anilistId: item.anilistId ?? null,
      metadataSource: item.source ?? null,
    });
    if (created && created.id && (item.anilistId || item.nameEn)) {
      void seasons.checkOne(created.id);
    }
  };

  // التصنيفات المتاحة ديناميكياً في النسخة العامة: «المشاهدة لاحقاً» دائماً + فقط التصنيفات التي أضاف لها المستخدم أعمالاً
  const availableCategories = useMemo<AnimeCategory[]>(() => {
    const present = new Set<AnimeCategory>();
    for (const anime of animeList) {
      if (anime.category && anime.category !== 'misc' && anime.category !== 'watchlater') {
        present.add(anime.category);
      }
    }
    return ['watchlater', ...Array.from(present)];
  }, [animeList]);

  useEffect(() => {
    if (selectedCategory !== 'all' && !availableCategories.includes(selectedCategory)) {
      setSelectedCategory('all');
    }
  }, [selectedCategory, availableCategories]);

  // Filter & Sorting Logic with Seamless Dual-Placement
  const filteredAnime = useMemo(() => {
    return animeList.filter(anime => {
      const isPlanToWatch = anime.status === 'watchlater' || anime.status === 'upcoming' || anime.category === 'watchlater';

      // 1. Category Filter Check
      if (selectedCategory !== 'all') {
        if (selectedCategory === 'watchlater') {
          if (!isPlanToWatch) return false;
        } else {
          if (anime.category !== selectedCategory) return false;
        }
      }

      // 2. Status Filter Check
      if (selectedStatus !== 'all') {
        if (selectedStatus === 'watchlater') {
          if (!isPlanToWatch) return false;
        } else {
          if (anime.status !== selectedStatus) return false;
        }
      }

      // 3. Search query: normalized Arabic/English titles, synopsis, IDs, status and category.
      if (searchQuery.trim()) {
        const q = normalizeSearchText(searchQuery);
        if (!q) return true;
        const fields = [
          anime.name,
          anime.nameEn,
          anime.synopsis,
          String(anime.id),
          anime.malId == null ? '' : String(anime.malId),
          anime.status,
          STATUSES[anime.status]?.label,
          anime.category,
          getCategoryMeta(anime.category).label,
        ].map(normalizeSearchText).filter(Boolean);
        const tokens = q.split(' ').filter(Boolean);
        if (!fields.some(value => value.includes(q) || (tokens.length > 1 && tokens.every(token => value.includes(token))))) return false;
      }
      return true;
    });
  }, [animeList, selectedCategory, selectedStatus, searchQuery]);

  // Group dynamically by ALL anime genres present in filteredAnime
  const groupedCategories: Record<string, AnimeItem[]> = {};
  const pushToGroup = (cat: string, item: AnimeItem) => {
    if (!groupedCategories[cat]) groupedCategories[cat] = [];
    groupedCategories[cat].push(item);
  };

  filteredAnime.forEach(anime => {
    const isPlanToWatch = anime.status === 'watchlater' || anime.status === 'upcoming' || anime.category === 'watchlater';
    const primaryCat = anime.category || 'misc';

    if (selectedCategory === 'all') {
      if (primaryCat !== 'watchlater') {
        pushToGroup(primaryCat, anime);
      }
      if (isPlanToWatch) {
        pushToGroup('watchlater', anime);
      }
    } else if (selectedCategory === 'watchlater') {
      pushToGroup('watchlater', anime);
    } else {
      pushToGroup(selectedCategory, anime);
    }
  });

  // Sort inside categories if specified
  for (const catKey in groupedCategories) {
    const list = groupedCategories[catKey];
    if (sortBy === 'rating') {
      list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else if (sortBy === 'episodes') {
      list.sort((a, b) => b.episodes - a.episodes);
    } else if (sortBy === 'name') {
      list.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    }
  }

  const activeDoneCount = animeList.filter(a => a.status === 'done').length;
  const activeTotalCount = animeList.filter(a => a.status !== 'watchlater').length;
  const globalPercent = activeTotalCount > 0 ? Math.round((activeDoneCount / activeTotalCount) * 100) : 0;

  if (googleAuth.loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center gap-2 text-sm dir-rtl">
        <Loader2 className="h-5 w-5 animate-spin text-purple-400" />
        <span>جارٍ التحقق من الجلسة...</span>
      </div>
    );
  }

  if (!googleAuth.user) {
    return <PublicAuthGate auth={googleAuth} />;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans pb-24 dir-rtl selection:bg-purple-600 selection:text-white">
      {/* Toast Banner */}
      {toastMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-purple-950/90 border border-purple-500/50 text-slate-100 text-xs sm:text-sm px-4 py-2.5 rounded-full shadow-2xl backdrop-blur-md flex items-center gap-2 animate-bounce">
          <Sparkles className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Header */}
      <Header
        animeList={animeList}
        onOpenAddModal={() => setIsAddModalOpen(true)}
        onResetData={ledger.resetData}
        googleAuth={googleAuth}
      />

      {/* Analytics Breakdown */}
      <AnalyticsSection animeList={animeList} />

      <BackupSyncSection
        animeList={animeList}
        onImport={ledger.mergeBackup}
        syncStatus={ledger.syncStatus}
        lastSyncedAt={ledger.lastSyncedAt}
      />

      <MediaTrackingSection
        animeList={animeList}
        progress={seasons.progress}
        lastCheckedAt={seasons.lastCheckedAt}
        onCheckAll={seasons.checkAll}
        onCheckQuick={seasons.checkQuick}
        onCancel={seasons.cancel}
        notificationsEnabled={notifications.enabled}
        notificationsSupported={notifications.supported}
        onEnableNotifications={notifications.enable}
        onSaveSeasonProgress={ledger.updateSeasonProgress}
      />

      {/* Filter & Sort Controls */}
      <ControlsSection
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        availableCategories={availableCategories}
        selectedStatus={selectedStatus}
        onSelectStatus={setSelectedStatus}
        sortBy={sortBy}
        onSortChange={setSortBy}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        onOpenQuickWatch={() => setIsQuickWatchOpen(true)}
        onOpenStremioSync={() => setIsStremioModalOpen(true)}
        stremioPendingCount={(stremioDiff?.proposals.length ?? 0) + (stremioDiff?.newAnimeProposals.length ?? 0)}
        onOpenAddModal={() => setIsAddModalOpen(true)}
        onSearchOnline={handleOnlineSearch}
        onlineSearching={onlineSearchLoading}
      />

      <OnlineSearchResults
        query={onlineSearchQuery}
        results={onlineSearchResults}
        loading={onlineSearchLoading}
        error={onlineSearchError}
        onAdd={addOnlineResult}
        onClose={() => {
          setOnlineSearchQuery('');
          setOnlineSearchResults([]);
          setOnlineSearchError(null);
        }}
      />

      {/* Main Anime Cards Container */}
      <main className="px-4 sm:px-8 py-6 max-w-7xl mx-auto space-y-8">
        {animeList.length === 0 ? (
          <div className="mx-auto max-w-2xl rounded-2xl border border-purple-500/25 bg-gradient-to-b from-slate-900/80 to-slate-950/90 p-8 text-center shadow-2xl space-y-4">
            <div className="text-4xl">✨</div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-100">
              مرحباً بك في السجل الشخصي للأنمي!
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              سجلّك فارغ حالياً وجاهز للتجربة. كل أنمي تضيفه يُحفظ <strong>بشكل دائم على جهازك (localStorage)</strong> وليس للجلسة فقط، ويمكنك أيضاً تسجيل الدخول بحساب <strong>Google</strong> لحفظ بياناتك باسم حسابك.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                className="rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-purple-500 cursor-pointer shadow-lg shadow-purple-900/30"
              >
                + إضافة أول أنمي
              </button>
              <button
                type="button"
                onClick={() => setIsStremioModalOpen(true)}
                className="rounded-xl border border-indigo-500/40 bg-indigo-950/50 px-4 py-2.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-900/60 cursor-pointer"
              >
                📺 استيراد من Stremio
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              أو اكتب اسم أي أنمي في خانة البحث بالأعلى واضغط <strong>Enter</strong> للبحث المباشر عبر AniList API.
            </p>
          </div>
        ) : filteredAnime.length === 0 ? (
          <div className="text-center py-16 bg-slate-900/30 border border-slate-800 rounded-2xl p-8">
            <div className="text-4xl mb-3">🔍</div>
            <h3 className="text-lg font-bold text-slate-300">لم يتم العثور على أنميات تطابق شروط البحث</h3>
            <p className="text-xs text-slate-500 mt-1">
              جرب البحث عن كلمة أخرى، أو إضافة أنمي جديد، أو استبدال الفلاتر.
            </p>
          </div>
        ) : (
          (Object.entries(groupedCategories) as [string, AnimeItem[]][]).map(([catKey, list]) => {
            if (list.length === 0) return null;
            const catMeta = getCategoryMeta(catKey);

            return (
              <section key={catKey} className="space-y-3">
                {/* Category Group Header */}
                <div
                  className="flex items-center justify-between pb-2 border-b"
                  style={{ borderColor: `${catMeta.hex}40` }}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-lg" style={{ color: catMeta.hex }}>
                      {catMeta.icon}
                    </span>
                    <h2 className="text-sm sm:text-base font-bold" style={{ color: catMeta.hex }}>
                      {catMeta.label}
                    </h2>
                  </div>
                  <span className="text-xs font-mono text-slate-500 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                    {list.length} أعمال
                  </span>
                </div>

                {/* Cards Grid or Compact List */}
                {viewMode === 'compact' ? (
                  <div className="divide-y divide-slate-800/80 overflow-hidden rounded-xl border border-slate-800 bg-slate-900/50">
                    {list.map((anime, animeIdx) => {
                      const statusMeta = STATUSES[anime.status];
                      return (
                        <div
                          key={`compact-${anime.id || animeIdx}-${anime.nameEn || anime.name}`}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-800/40"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-semibold text-slate-100">{anime.name}</span>
                              {statusMeta && (
                                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${statusMeta.color}`}>
                                  {statusMeta.label}
                                </span>
                              )}
                            </div>
                            {anime.nameEn && anime.nameEn !== anime.name && (
                              <div className="truncate text-[10px] text-slate-500">{anime.nameEn}</div>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {anime.rating != null && (
                              <span className="text-[11px] font-semibold text-amber-300">★ {anime.rating}</span>
                            )}
                            <span className="min-w-[54px] text-center font-mono text-[11px] text-slate-300">
                              {anime.watchedEps}/{anime.episodes || '؟'}
                            </span>
                            <button
                              type="button"
                              onClick={() => ledger.updateEpisode(anime.id, Math.max(0, (anime.watchedEps || 0) - 1))}
                              className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                              title="إنقاص حلقة"
                            >
                              -
                            </button>
                            <button
                              type="button"
                              onClick={() => ledger.updateEpisode(anime.id, (anime.watchedEps || 0) + 1)}
                              className="rounded bg-purple-600/80 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-purple-500 cursor-pointer"
                              title="زيادة حلقة"
                            >
                              +1
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {list.map((anime, animeIdx) => (
                      <AnimeCard
                        key={`anime-${anime.id || animeIdx}-${anime.nameEn || anime.name}`}
                        anime={anime}
                        onUpdateEpisode={ledger.updateEpisode}
                        onUpdateStatus={ledger.updateStatus}
                        onUpdateRating={ledger.updateRating}
                        onDeleteAnime={ledger.deleteAnime}
                        onCheckSeason={anime.category === 'secret' ? undefined : seasons.checkOne}
                        onSaveSeasonProgress={ledger.updateSeasonProgress}
                        isCheckingSeason={seasons.progress.running && seasons.progress.singleId === anime.id}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })
        )}
      </main>

      {/* Peak Masterpieces List */}
      <PeakSection animeList={animeList} />

      {/* Smart Arabic Assistant Widget */}
      <SmartChatWidget
        animeList={animeList}
        authUserId={googleAuth.user?.sub ?? null}
        serverGeminiConfigured={googleAuth.serverGeminiConfigured}
        onAddAnime={ledger.addAnime}
        onAddMultipleAnime={ledger.addMultipleAnime}
        onUpdateProgress={ledger.updateProgress}
        onUpdateCategory={ledger.updateCategory}
        onDeleteAnimeByName={ledger.deleteByName}
      />

      {/* Quick Watch Picker Modal */}
      <QuickWatchModal
        isOpen={isQuickWatchOpen}
        onClose={() => setIsQuickWatchOpen(false)}
        animeList={animeList}
        onUpdateEpisode={ledger.updateEpisode}
      />

      {/* Stremio Sync & Interactive Review Canvas Modal */}
      <StremioSyncCanvasModal
        isOpen={isStremioModalOpen}
        onClose={() => setIsStremioModalOpen(false)}
        animeList={animeList}
        onApplyProposals={handleApplyStremioProposals}
        initialDiff={stremioDiff}
        onDiffUpdated={setStremioDiff}
      />

      {/* Add Anime Modal */}
      <AddAnimeModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddAnime={ledger.addAnime}
      />

      {/* Persistent Footer */}
      <footer className="fixed bottom-0 left-0 right-0 z-30 bg-slate-950/90 border-t border-purple-900/20 py-3 px-4 text-center text-slate-400 text-xs font-mono backdrop-blur-md">
        السجل الشامل V15 — {activeDoneCount}/{activeTotalCount} مكتمل ({globalPercent}%) • مدعوم بـ Jikan و AniList و Kitsu والمساعد الذكي
      </footer>
    </div>
  );
}
