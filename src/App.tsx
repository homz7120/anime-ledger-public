import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AnimeItem, AnimeCategory, AnimeStatus, AppSectionTab, CategorySystem, JikanAnimeResult } from './types';
import { STATUSES } from './data/constants';
import {
  computeCategoryTabCounts,
  getCategoryMeta,
  getEffectiveDisplayCategory,
  inferCategoryFromGenres,
  LEGACY_CATEGORY_ORDER,
  mapCategoryToLegacy,
  matchesCategoryFilter,
  normalizeAnimeGenres,
  normalizeCategorySlug,
} from './lib/categories';
import { useAnimeLedger } from './hooks/useAnimeLedger';
import { useMangaLedger } from './hooks/useMangaLedger';
import { useAuthorNews } from './hooks/useAuthorNews';
import { useGoogleAuth } from './hooks/useGoogleAuth';
import { useSeasonChecker } from './hooks/useSeasonChecker';
import { useReleaseNotifications } from './hooks/useReleaseNotifications';
import { resolveMultiCategoryEnabled, useUserSyncState } from './hooks/useUserSyncState';
import { normalizeSearchText } from './lib/animeList';
import { searchJikanAnimeList } from './services/jikanApi';
import {
  buildStremioDiffFingerprint,
  buildStremioSyncDiff,
  fetchStremioWatched,
  mergeIgnoredStremioStore,
  pruneStremioDiffAgainstLedger,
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
import { AddMangaModal } from './components/AddMangaModal';
import { MangaSection } from './components/MangaSection';
import { AuthorNewsSection } from './components/AuthorNewsSection';
import { QuickWatchModal } from './components/QuickWatchModal';
import {
  STREMIO_AUTH_KEY_STORAGE,
  STREMIO_DISMISSED_FP_STORAGE,
  StremioSyncCanvasModal,
} from './components/StremioSyncCanvasModal';
import { SmartChatWidget } from './components/SmartChatWidget';
import { OnlineSearchResults } from './components/OnlineSearchResults';
import { BackupSyncSection } from './components/BackupSyncSection';
import { RecategorizeModal } from './components/RecategorizeModal';
import { PublicAuthGate } from './components/PublicAuthGate';
import { SettingsModal, type SettingsTabId } from './components/SettingsModal';
import { useAppSettings } from './hooks/useAppSettings';
import { getGridColumnsClass } from './lib/appSettings';
import {
  formatNumber,
  getLocalizedCategoryLabel,
  getLocalizedStatusLabel,
  I18nProvider,
  translate,
  type TranslationKey,
} from './lib/i18n';
import { ArrowUp, BookOpen, Film, Loader2, Newspaper, Pin, Plus, RotateCcw, Sparkles, Tv } from 'lucide-react';

export default function App() {
  const authToastRef = useRef<(msg: string) => void>(() => {});
  const onAuthToast = useCallback((msg: string) => authToastRef.current(msg), []);
  const googleAuth = useGoogleAuth(onAuthToast);
  const authUserId = googleAuth.user?.sub ?? null;
  const authReady = !googleAuth.loading && Boolean(authUserId);
  const userSyncState = useUserSyncState(authUserId, authReady);
  const syncBridge = useMemo(
    () => ({
      hydrated: userSyncState.hydrated,
      preferences: userSyncState.state.preferences,
      updatePreferences: userSyncState.updatePreferences,
    }),
    [userSyncState.hydrated, userSyncState.state.preferences, userSyncState.updatePreferences]
  );
  const appSettings = useAppSettings(authUserId, syncBridge);
  const lang = appSettings.settings.language;
  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang]
  );
  const statusLabel = useCallback((status: AnimeStatus) => getLocalizedStatusLabel(status, lang), [lang]);
  const categoryLabel = useCallback((slug: string) => getLocalizedCategoryLabel(slug, lang), [lang]);
  const fmtNum = useCallback((val: number) => formatNumber(val, lang), [lang]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabId>('general');
  const openSettings = useCallback((tab: SettingsTabId = 'general') => {
    setSettingsInitialTab(tab);
    setIsSettingsOpen(true);
  }, []);
  const ledger = useAnimeLedger(authUserId, {
    onDeletedAdded: userSyncState.addDeletedTitles,
    onDeletedRemoved: userSyncState.removeDeletedTitles,
    onDeletedCleared: userSyncState.clearDeletedTitles,
  });
  const { animeList, toastMessage } = ledger;
  authToastRef.current = ledger.showToast;
  const mangaLedger = useMangaLedger(authUserId, ledger.showToast, { authReady });
  const authorNews = useAuthorNews(authUserId, ledger.showToast, { authReady });
  const seasons = useSeasonChecker(
    ledger.listRef,
    ledger.applySeasonResult,
    ledger.showToast,
    userSyncState.state.lastSeasonCheckAt,
    userSyncState.setLastSeasonCheckAt
  );
  const notifications = useReleaseNotifications(animeList, ledger.showToast);

  const [activeSection, setActiveSectionState] = useState<AppSectionTab>(
    () => userSyncState.state.preferences.activeSection ?? 'anime'
  );
  const sectionTouchedRef = useRef(false);
  const appliedInitialSectionRef = useRef(false);
  useEffect(() => {
    if (!authReady) {
      sectionTouchedRef.current = false;
      appliedInitialSectionRef.current = false;
      setActiveSectionState('anime');
      return;
    }
    if (!userSyncState.hydrated || sectionTouchedRef.current || appliedInitialSectionRef.current) return;
    appliedInitialSectionRef.current = true;
    const savedSection = userSyncState.state.preferences.activeSection;
    if (savedSection) setActiveSectionState(savedSection);
  }, [authReady, userSyncState.hydrated, userSyncState.state.preferences.activeSection]);

  const setActiveSection = useCallback((next: AppSectionTab) => {
    sectionTouchedRef.current = true;
    setActiveSectionState(next);
    userSyncState.updatePreferences({ activeSection: next });
  }, [userSyncState]);

  const viewMode = userSyncState.state.preferences.viewMode ?? 'cards';
  const setViewMode = (next: 'cards' | 'compact') => userSyncState.updatePreferences({ viewMode: next });
  const sortBy = userSyncState.state.preferences.sortBy ?? 'default';
  const setSortBy = (next: 'default' | 'rating' | 'episodes' | 'name') =>
    userSyncState.updatePreferences({ sortBy: next });
  const categorySystem: CategorySystem =
    userSyncState.state.preferences.categorySystem === 'legacy' ? 'legacy' : 'expanded';
  const multiCategoryEnabled: boolean = resolveMultiCategoryEnabled(userSyncState.state.preferences);
  const setCategorySystemMode = useCallback((next: CategorySystem) => {
    userSyncState.updatePreferences({ categorySystem: next });
    if (next === 'legacy') {
      setSelectedCategory(prev => {
        if (prev === 'all') return 'all';
        const slug = normalizeCategorySlug(prev);
        if ((LEGACY_CATEGORY_ORDER as readonly string[]).includes(slug)) {
          return slug as AnimeCategory;
        }
        return mapCategoryToLegacy(prev);
      });
    }
  }, [userSyncState]);
  const setMultiCategoryMode = useCallback((next: boolean) => {
    userSyncState.updatePreferences({ multiCategoryEnabled: next });
  }, [userSyncState]);
  const pinnedAnimeSet = useMemo(
    () => new Set(userSyncState.state.pinnedAnimeIds),
    [userSyncState.state.pinnedAnimeIds]
  );

  const overallSyncStatus = useMemo(() => {
    const statuses = [ledger.syncStatus, mangaLedger.syncStatus, userSyncState.syncStatus];
    if (statuses.includes('saving')) return 'saving' as const;
    if (statuses.includes('offline')) return 'offline' as const;
    if (statuses.every(s => s === 'saved')) return 'saved' as const;
    return 'idle' as const;
  }, [ledger.syncStatus, mangaLedger.syncStatus, userSyncState.syncStatus]);

  const overallLastSyncedAt = useMemo(
    () =>
      [ledger.lastSyncedAt, mangaLedger.lastSyncedAt, userSyncState.lastSyncedAt]
        .filter((t): t is string => Boolean(t))
        .sort()
        .pop() ?? null,
    [ledger.lastSyncedAt, mangaLedger.lastSyncedAt, userSyncState.lastSyncedAt]
  );

  const [isAddMangaModalOpen, setIsAddMangaModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<AnimeCategory | 'all'>('all');
  const [selectedStatus, setSelectedStatus] = useState<AnimeStatus | 'all'>('all');
  const [isQuickWatchOpen, setIsQuickWatchOpen] = useState(false);
  const [isStremioModalOpen, setIsStremioModalOpen] = useState(false);
  const [isRecategorizeOpen, setIsRecategorizeOpen] = useState(false);
  const [stremioDiff, setStremioDiff] = useState<StremioSyncDiff | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [onlineSearchQuery, setOnlineSearchQuery] = useState('');
  const [onlineSearchResults, setOnlineSearchResults] = useState<JikanAnimeResult[]>([]);
  const [onlineSearchLoading, setOnlineSearchLoading] = useState(false);
  const [onlineSearchError, setOnlineSearchError] = useState<string | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const animeSearchRef = useRef<HTMLInputElement | null>(null);
  const mangaSearchRef = useRef<HTMLInputElement | null>(null);
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const autoStremioCheckedForRef = useRef<string | null>(null);
  const isStremioModalOpenRef = useRef(isStremioModalOpen);
  isStremioModalOpenRef.current = isStremioModalOpen;

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 480);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const isAnyModalOpen =
      isQuickWatchOpen || isStremioModalOpen || isAddModalOpen || isAddMangaModalOpen || isRecategorizeOpen || isSettingsOpen;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!authReady) return;
      const target = e.target as HTMLElement | null;
      const isEditable =
        target != null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (isAnyModalOpen) return;
        e.preventDefault();
        if (activeSection === 'manga') {
          mangaSearchRef.current?.focus();
          mangaSearchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
          if (activeSection !== 'anime') setActiveSection('anime');
          requestAnimationFrame(() => {
            animeSearchRef.current?.focus();
            animeSearchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        }
        return;
      }

      if (e.key === '/' && !isEditable && !isAnyModalOpen && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (activeSection === 'manga') {
          e.preventDefault();
          mangaSearchRef.current?.focus();
          mangaSearchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (activeSection === 'anime') {
          e.preventDefault();
          animeSearchRef.current?.focus();
          animeSearchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && !isAnyModalOpen) {
        if (e.key === '1') {
          e.preventDefault();
          setActiveSection('anime');
        } else if (e.key === '2') {
          e.preventDefault();
          setActiveSection('manga');
        } else if (e.key === '3') {
          e.preventDefault();
          setActiveSection('authors');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    authReady,
    activeSection,
    isQuickWatchOpen,
    isStremioModalOpen,
    isAddModalOpen,
    isAddMangaModalOpen,
    isRecategorizeOpen,
    isSettingsOpen,
    setActiveSection,
  ]);

  // فحص تلقائي لمرة واحدة بعد اكتمال المصادقة ومزامنة السجل والحالة السحابية، ويفتح لوحة المعاينة عند وجود تعديلات جديدة غير متجاهلة
  useEffect(() => {
    if (!authReady || !ledger.hydrated || !userSyncState.hydrated) return;
    const sessionScope = authUserId ?? 'anon';
    if (autoStremioCheckedForRef.current === sessionScope) return;
    autoStremioCheckedForRef.current = sessionScope;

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
        const latestUserState = userSyncState.stateRef.current;

        if (baseDiff.unmatchedWatched.length > 0) {
          const activeCategorySystem: CategorySystem =
            latestUserState.preferences.categorySystem === 'legacy' ? 'legacy' : 'expanded';
          const verifiedNewAnime = await resolveNewAnimeFromStremio(
            baseDiff.unmatchedWatched,
            ledger.listRef.current,
            {
              categorySystem: activeCategorySystem,
              contentFilterOverrides: {
                allowlist: latestUserState.contentFilterAllowlist,
                blocklist: latestUserState.contentFilterBlocklist,
              },
            }
          );
          if (cancelled) return;
          const verifiedIds = new Set(verifiedNewAnime.map(n => n.stremioId));
          finalDiff = {
            ...baseDiff,
            newAnimeProposals: verifiedNewAnime,
            unmatchedWatched: baseDiff.unmatchedWatched.filter(u => !verifiedIds.has(u.id)),
          };
        }

        finalDiff = pruneStremioDiffAgainstLedger(
          finalDiff,
          ledger.listRef.current,
          latestUserState.stremioIgnored
        );
        setStremioDiff(finalDiff);
        const totalPending = finalDiff.proposals.length + finalDiff.newAnimeProposals.length;
        if (totalPending > 0) {
          const fp = buildStremioDiffFingerprint(finalDiff);
          let localDismissed = '';
          try {
            localDismissed = localStorage.getItem(STREMIO_DISMISSED_FP_STORAGE) || sessionStorage.getItem(STREMIO_DISMISSED_FP_STORAGE) || '';
          } catch {
            // ignore
          }
          const cloudDismissedFp = latestUserState.stremioDismissedFingerprint || '';
          const isDismissed = fp === cloudDismissedFp || fp === localDismissed;
          if (!isDismissed && !isStremioModalOpenRef.current) {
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
  }, [authReady, authUserId, ledger.hydrated, userSyncState.hydrated, ledger.listRef, userSyncState.stateRef]);

  // تقليص الاقتراحات العالقة تلقائياً عند تحديث السجل أو قائمة التجاهل من جهاز آخر دون إعادة فتح النافذة
  useEffect(() => {
    setStremioDiff(prev => {
      if (!prev) return prev;
      const pruned = pruneStremioDiffAgainstLedger(prev, animeList, userSyncState.state.stremioIgnored);
      if (
        pruned.proposals.length === prev.proposals.length &&
        pruned.newAnimeProposals.length === prev.newAnimeProposals.length
      ) {
        return prev;
      }
      return pruned;
    });
  }, [animeList, userSyncState.state.stremioIgnored]);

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
        ...(Array.isArray(item.genres) && item.genres.length > 0
          ? { genres: normalizeAnimeGenres(item.genres) }
          : {}),
      });
      if (created?.id) addedIds.push(created.id);
    }

    if (stremioDiff) {
      const fp = buildStremioDiffFingerprint(stremioDiff);
      if (fp && fp !== '|') {
        try {
          localStorage.setItem(STREMIO_DISMISSED_FP_STORAGE, fp);
        } catch {
          // ignore storage errors
        }
        userSyncState.setStremioDismissedFingerprint(fp);
      }
    }

    ledger.flushNow();
    await userSyncState.flushNow();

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
    const normalizedGenres = normalizeAnimeGenres(item.genres);
    const inferredCategory: AnimeCategory = inferCategoryFromGenres(item.genres, {
      title: `${item.nameAr || ''} ${item.nameEn || ''}`,
      synopsis: item.synopsis,
      year: item.year ?? null,
      tags: item.tags ?? null,
      fallback: 'misc',
      categorySystem,
    });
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
      ...(normalizedGenres.length > 0 ? { genres: normalizedGenres } : {}),
    });
    if (created && created.id && (item.anilistId || item.nameEn)) {
      void seasons.checkOne(created.id);
    }
  };

  // أعداد التصنيفات مع احترام النظام النشط (موسّع / كلاسيكي) وتعدد التصنيفات وعزل «طي الكتمان»
  const categoryCounts = useMemo<Record<string, number>>(
    () => computeCategoryTabCounts(animeList, multiCategoryEnabled, categorySystem),
    [animeList, multiCategoryEnabled, categorySystem]
  );

  // التصنيفات المتاحة ديناميكياً في النسخة العامة: «المشاهدة لاحقاً» دائماً + فقط التصنيفات غير الفارغة
  const availableCategories = useMemo<AnimeCategory[]>(() => {
    const result: AnimeCategory[] = ['watchlater'];
    if (categorySystem === 'legacy') {
      for (const cat of LEGACY_CATEGORY_ORDER) {
        if (cat === 'watchlater') continue;
        if ((categoryCounts[cat] ?? 0) > 0) result.push(cat);
      }
      return result;
    }
    for (const [cat, count] of Object.entries(categoryCounts) as [string, number][]) {
      if (cat === 'watchlater' || cat === 'misc' || count <= 0) continue;
      result.push(cat as AnimeCategory);
    }
    return result;
  }, [categorySystem, categoryCounts]);

  useEffect(() => {
    if (selectedCategory !== 'all' && !availableCategories.includes(selectedCategory)) {
      setSelectedCategory('all');
    }
  }, [selectedCategory, availableCategories]);

  // Filter & Sorting Logic with Seamless Dual-Placement
  const filteredAnime = useMemo(() => {
    return animeList.filter(anime => {
      const primarySlug = normalizeCategorySlug(anime.category || 'misc') || 'misc';
      const isSecret = primarySlug === 'secret';
      const isPlanToWatch =
        !isSecret && (anime.status === 'watchlater' || anime.status === 'upcoming' || primarySlug === 'watchlater');

      // 1. Category Filter Check
      if (selectedCategory !== 'all') {
        if (selectedCategory === 'watchlater') {
          if (!isPlanToWatch) return false;
        } else if (!matchesCategoryFilter(anime, selectedCategory, multiCategoryEnabled, categorySystem)) {
          return false;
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

      // 3. Search query: normalized Arabic/English titles, synopsis, IDs, status, category and secondary genres.
      if (deferredSearchQuery.trim()) {
        const q = normalizeSearchText(deferredSearchQuery);
        if (!q) return true;
        const effectiveCat = getEffectiveDisplayCategory(anime, categorySystem);
        const genreFields = isSecret
          ? []
          : normalizeAnimeGenres(anime.genres).flatMap(g => [g, getCategoryMeta(g).label]);
        const fields = [
          anime.name,
          anime.nameEn,
          anime.synopsis,
          String(anime.id),
          anime.malId == null ? '' : String(anime.malId),
          anime.status,
          STATUSES[anime.status]?.label,
          anime.category,
          effectiveCat,
          getCategoryMeta(effectiveCat).label,
          ...genreFields,
        ].map(normalizeSearchText).filter(Boolean);
        const tokens = q.split(' ').filter(Boolean);
        if (!fields.some(value => value.includes(q) || (tokens.length > 1 && tokens.every(token => value.includes(token))))) return false;
      }
      return true;
    });
  }, [animeList, selectedCategory, selectedStatus, deferredSearchQuery, multiCategoryEnabled, categorySystem]);

  // Group dynamically by ALL anime genres present in filteredAnime (pinned items stay on top)
  const groupedCategories = useMemo(() => {
    const groups: Record<string, AnimeItem[]> = {};
    const pushToGroup = (cat: string, item: AnimeItem) => {
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    };

    filteredAnime.forEach(anime => {
      const primarySlug = normalizeCategorySlug(anime.category || 'misc') || 'misc';
      const isSecret = primarySlug === 'secret';
      const isPlanToWatch =
        !isSecret && (anime.status === 'watchlater' || anime.status === 'upcoming' || primarySlug === 'watchlater');
      const primaryCat =
        categorySystem === 'legacy'
          ? String(getEffectiveDisplayCategory(anime, 'legacy'))
          : primarySlug;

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

    for (const catKey in groups) {
      const list = groups[catKey];
      if (sortBy === 'rating') {
        list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      } else if (sortBy === 'episodes') {
        list.sort((a, b) => b.episodes - a.episodes);
      } else if (sortBy === 'name') {
        list.sort((a, b) => a.name.localeCompare(b.name, lang));
      }
      if (pinnedAnimeSet.size > 0) {
        list.sort((a, b) => Number(pinnedAnimeSet.has(b.id)) - Number(pinnedAnimeSet.has(a.id)));
      }
    }
    return groups;
  }, [filteredAnime, selectedCategory, sortBy, pinnedAnimeSet, categorySystem, lang]);

  const { activeDoneCount, activeTotalCount, globalPercent } = useMemo(() => {
    const done = animeList.filter(a => a.status === 'done').length;
    const total = animeList.filter(a => a.status !== 'watchlater').length;
    return {
      activeDoneCount: done,
      activeTotalCount: total,
      globalPercent: total > 0 ? Math.round((done / total) * 100) : 0,
    };
  }, [animeList]);

  const stremioPendingCount = (stremioDiff?.proposals.length ?? 0) + (stremioDiff?.newAnimeProposals.length ?? 0);

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedStatus('all');
    setSortBy('default');
  };

  if (googleAuth.loading) {
    return (
      <I18nProvider language={lang} onLanguageChange={appSettings.setLanguage}>
        <div className="app-shell min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center gap-2 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-purple-400" />
          <span>{t('app.loadingSession')}</span>
        </div>
      </I18nProvider>
    );
  }

  if (!googleAuth.user) {
    return (
      <I18nProvider language={lang} onLanguageChange={appSettings.setLanguage}>
        <PublicAuthGate auth={googleAuth} />
      </I18nProvider>
    );
  }

  return (
    <I18nProvider language={lang} onLanguageChange={appSettings.setLanguage}>
    <div className="app-shell min-h-screen bg-slate-950 text-slate-100 font-sans pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-20 selection:bg-purple-600 selection:text-white">
      {/* Toast Banner */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 sm:top-[72px] left-1/2 -translate-x-1/2 z-50 max-w-[92vw] bg-purple-950/95 border border-purple-500/50 text-slate-100 text-xs sm:text-sm px-4 py-2.5 rounded-full shadow-2xl backdrop-blur-md flex items-center gap-2 animate-fadeIn"
        >
          <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate" dir="auto">{toastMessage}</span>
        </div>
      )}

      {/* Main Header (Unified Sticky Navbar + Anime Hero Stats) */}
      <Header
        animeList={animeList}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        mangaCount={mangaLedger.mangaList.length}
        authorsCount={authorNews.authors.length}
        stremioPendingCount={stremioPendingCount}
        onOpenStremioSync={() => setIsStremioModalOpen(true)}
        onOpenAddModal={() => setIsAddModalOpen(true)}
        onOpenAddMangaModal={() => setIsAddMangaModalOpen(true)}
        onOpenSettings={openSettings}
        onResetData={ledger.resetData}
        googleAuth={googleAuth}
      />

      {activeSection === 'authors' ? (
        <AuthorNewsSection
          authors={authorNews.authors}
          newsItems={authorNews.newsItems}
          mangaList={mangaLedger.mangaList}
          loading={authorNews.loading}
          error={authorNews.error}
          cachedAt={authorNews.cachedAt}
          fromCache={authorNews.fromCache}
          onFollowAuthor={authorNews.followAuthor}
          onUnfollowAuthor={authorNews.unfollowAuthor}
          onRefreshNews={authorNews.refreshNews}
          isAuthorFollowed={authorNews.isAuthorFollowed}
        />
      ) : activeSection === 'manga' ? (
        <div className="pt-4 sm:pt-5 space-y-5">
          <BackupSyncSection
            animeList={animeList}
            onImport={ledger.mergeBackup}
            mangaList={mangaLedger.mangaList}
            onImportManga={mangaLedger.mergeMangaBackup}
            followedAuthors={authorNews.authors}
            onImportAuthors={authorNews.mergeAuthorsBackup}
            userState={userSyncState.state}
            onImportUserState={userSyncState.mergeImportedState}
            syncStatus={overallSyncStatus}
            lastSyncedAt={overallLastSyncedAt}
          />
          <MangaSection
            mangaList={mangaLedger.mangaList}
            onAddManga={mangaLedger.addManga}
            onUpdateChapter={mangaLedger.updateChapter}
            onUpdateStatus={mangaLedger.updateStatus}
            onUpdateRating={mangaLedger.updateRating}
            onDeleteManga={mangaLedger.deleteManga}
            onOpenAddModal={() => setIsAddMangaModalOpen(true)}
            onFollowAuthor={authorNews.followMangaAuthor}
            isAuthorFollowed={authorNews.isAuthorFollowed}
            viewMode={userSyncState.state.preferences.mangaViewMode ?? 'cards'}
            onViewModeChange={mode => userSyncState.updatePreferences({ mangaViewMode: mode })}
            sortBy={userSyncState.state.preferences.mangaSortBy ?? 'default'}
            onSortChange={sort => userSyncState.updatePreferences({ mangaSortBy: sort })}
            pinnedMangaIds={userSyncState.state.pinnedMangaIds}
            onTogglePinManga={userSyncState.togglePinManga}
            searchInputRef={mangaSearchRef}
            categorySystem={categorySystem}
            gridColumns={appSettings.settings.appearance.gridColumns}
            showGlobalRatings={appSettings.settings.experience.showGlobalRatings}
            showPersonalRatings={appSettings.settings.experience.showPersonalRatings}
            hideSpoilers={appSettings.settings.experience.hideSpoilers}
            confirmBeforeDelete={appSettings.settings.experience.confirmBeforeDelete}
          />
        </div>
      ) : (
        <>
          {/* Analytics Breakdown */}
          {appSettings.settings.experience.showAnalyticsSection && (
            <AnalyticsSection animeList={animeList} />
          )}

          <BackupSyncSection
            animeList={animeList}
            onImport={ledger.mergeBackup}
            mangaList={mangaLedger.mangaList}
            onImportManga={mangaLedger.mergeMangaBackup}
            followedAuthors={authorNews.authors}
            onImportAuthors={authorNews.mergeAuthorsBackup}
            userState={userSyncState.state}
            onImportUserState={userSyncState.mergeImportedState}
            syncStatus={overallSyncStatus}
            lastSyncedAt={overallLastSyncedAt}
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
            collapsed={userSyncState.state.preferences.trackingCollapsed}
            onToggleCollapsed={next => userSyncState.updatePreferences({ trackingCollapsed: next })}
          />

          {/* Filter & Sort Controls */}
          <ControlsSection
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            availableCategories={availableCategories}
            categoryCounts={categoryCounts}
            categorySystem={categorySystem}
            onCategorySystemChange={setCategorySystemMode}
            multiCategoryEnabled={multiCategoryEnabled}
            onMultiCategoryChange={setMultiCategoryMode}
            onOpenRecategorize={() => setIsRecategorizeOpen(true)}
            selectedStatus={selectedStatus}
            onSelectStatus={setSelectedStatus}
            sortBy={sortBy}
            onSortChange={setSortBy}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onOpenQuickWatch={() => setIsQuickWatchOpen(true)}
            onOpenStremioSync={() => setIsStremioModalOpen(true)}
            stremioPendingCount={stremioPendingCount}
            onOpenAddModal={() => setIsAddModalOpen(true)}
            onSearchOnline={handleOnlineSearch}
            onlineSearching={onlineSearchLoading}
            searchInputRef={animeSearchRef}
            totalCount={animeList.length}
            filteredCount={filteredAnime.length}
            onResetFilters={handleResetFilters}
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
          <main className="app-container py-5 sm:py-6 space-y-8">
            {animeList.length === 0 ? (
              <div className="mx-auto max-w-2xl rounded-2xl border border-purple-500/25 bg-gradient-to-b from-slate-900/80 to-slate-950/90 p-6 sm:p-8 text-center shadow-2xl space-y-4">
                <div className="text-4xl">✨</div>
                <h2 className="text-lg sm:text-xl font-bold text-slate-100">
                  {t('empty.welcomeTitle')}
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  {t('empty.welcomeDesc')}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(true)}
                    className="app-accent-btn touch-btn rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-purple-500 cursor-pointer shadow-lg shadow-purple-900/30"
                  >
                    {t('empty.addFirstAnime')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsStremioModalOpen(true)}
                    className="touch-btn rounded-xl border border-indigo-500/40 bg-indigo-950/50 px-4 py-2.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-900/60 cursor-pointer"
                  >
                    {t('empty.importStremio')}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  {t('empty.searchTip')}
                </p>
              </div>
            ) : filteredAnime.length === 0 ? (
              <div className="text-center py-14 sm:py-16 bg-slate-900/30 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-3">
                <div className="text-4xl">🔍</div>
                <h3 className="text-base sm:text-lg font-bold text-slate-300">{t('empty.noResultsTitle')}</h3>
                <p className="text-xs text-slate-500">
                  {t('empty.noResultsDesc')}
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-950/50 px-4 py-2 text-xs font-semibold text-purple-200 hover:bg-purple-900/60 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t('controls.clearFiltersAndSearch')}</span>
                </button>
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
                          {categoryLabel(catKey)}
                        </h2>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-500 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                        {t('controls.worksCount', { count: fmtNum(list.length) })}
                      </span>
                    </div>

                    {/* Cards Grid or Compact List */}
                    {viewMode === 'compact' ? (
                      <div className="divide-y divide-slate-800/80 overflow-hidden rounded-xl border border-slate-800 bg-slate-900/50">
                        {list.map((anime, animeIdx) => {
                          const statusMeta = STATUSES[anime.status];
                          const isPinned = pinnedAnimeSet.has(anime.id);
                          const shouldBlurSecret =
                            anime.category === 'secret' && appSettings.settings.experience.blurSecretTitles;
                          return (
                            <div
                              key={`compact-${anime.id || animeIdx}-${anime.nameEn || anime.name}`}
                              className="card-cv flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs hover:bg-slate-800/40"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span
                                    dir="auto"
                                    className={`truncate font-semibold text-slate-100 ${shouldBlurSecret ? 'blur-xs hover:blur-none transition' : ''}`}
                                  >
                                    {anime.name}
                                  </span>
                                  {statusMeta && (
                                    <span
                                      className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                                      style={{
                                        color: statusMeta.color,
                                        backgroundColor: `${statusMeta.color}20`,
                                        borderColor: `${statusMeta.color}40`,
                                      }}
                                    >
                                      {statusLabel(anime.status)}
                                    </span>
                                  )}
                                </div>
                                {anime.nameEn && anime.nameEn !== anime.name && (
                                  <div dir="auto" className={`truncate text-[10px] text-slate-500 ${shouldBlurSecret ? 'blur-xs hover:blur-none transition' : ''}`}>
                                    {anime.nameEn}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => userSyncState.togglePinAnime(anime.id)}
                                  title={isPinned ? t('card.unpin') : t('card.pinTop')}
                                  aria-label={isPinned ? t('card.unpin') : t('card.pin')}
                                  className={`touch-btn inline-flex items-center justify-center rounded-lg border p-1.5 cursor-pointer ${
                                    isPinned
                                      ? 'border-amber-500/50 bg-amber-950/50 text-amber-300'
                                      : 'border-slate-800 bg-slate-950 text-slate-500 hover:text-amber-200'
                                  }`}
                                >
                                  <Pin className={`h-3.5 w-3.5 ${isPinned ? 'fill-amber-400' : ''}`} />
                                </button>
                                {appSettings.settings.experience.showPersonalRatings && anime.rating != null && (
                                  <span dir="ltr" className="text-[11px] font-semibold text-amber-300 tabular-nums">★ {anime.rating}</span>
                                )}
                                <span dir="ltr" className="min-w-[54px] text-center font-mono tabular-nums text-[11px] text-slate-300">
                                  {anime.watchedEps}/{anime.episodes || '?'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => ledger.updateEpisode(anime.id, Math.max(0, (anime.watchedEps || 0) - 1))}
                                  className="touch-btn inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:bg-slate-800 cursor-pointer tabular-nums"
                                  title={t('card.decEp')}
                                  aria-label={t('card.decEp')}
                                >
                                  -1
                                </button>
                                <button
                                  type="button"
                                  onClick={() => ledger.updateEpisode(anime.id, (anime.watchedEps || 0) + 1)}
                                  className="app-accent-btn touch-btn inline-flex items-center justify-center rounded-lg bg-purple-600/85 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-purple-500 cursor-pointer tabular-nums"
                                  title={t('card.incEp')}
                                  aria-label={t('card.incEp')}
                                >
                                  +1
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className={`${getGridColumnsClass(appSettings.settings.appearance.gridColumns)} app-cards-grid gap-3 sm:gap-4`}>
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
                            isPinned={pinnedAnimeSet.has(anime.id)}
                            onTogglePin={userSyncState.togglePinAnime}
                            showGlobalRatings={appSettings.settings.experience.showGlobalRatings}
                            showPersonalRatings={appSettings.settings.experience.showPersonalRatings}
                            showGenrePills={appSettings.settings.experience.showGenrePills}
                            hideSpoilers={appSettings.settings.experience.hideSpoilers}
                            blurSecretTitles={appSettings.settings.experience.blurSecretTitles}
                            confirmBeforeDelete={appSettings.settings.experience.confirmBeforeDelete}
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
          {appSettings.settings.experience.showPeakSection && (
            <PeakSection animeList={animeList} />
          )}
        </>
      )}

      {/* Scroll To Top Floating Button */}
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label={t('app.scrollToTop')}
          title={t('app.scrollToTop')}
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] end-3 md:bottom-14 md:end-5 z-40 h-11 w-11 rounded-full border border-purple-500/40 bg-slate-900/90 text-purple-200 shadow-xl backdrop-blur-md flex items-center justify-center hover:bg-purple-900/70 hover:text-white active:scale-95 transition-all cursor-pointer animate-fadeIn"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      )}

      {/* Smart Assistant Widget */}
      <SmartChatWidget
        animeList={animeList}
        authUserId={authUserId}
        serverGeminiConfigured={googleAuth.serverGeminiConfigured}
        aiConfig={appSettings.settings.ai}
        activeApiKey={appSettings.apiKeys[appSettings.settings.ai.provider] || ''}
        onUpdateAI={appSettings.updateAI}
        onOpenSettings={openSettings}
        onAddAnime={ledger.addAnime}
        onAddMultipleAnime={ledger.addMultipleAnime}
        onUpdateProgress={ledger.updateProgress}
        onUpdateCategory={ledger.updateCategory}
        onDeleteAnimeByName={ledger.deleteByName}
        aiProvider={userSyncState.state.preferences.aiProvider}
        onAiProviderChange={provider => userSyncState.updatePreferences({ aiProvider: provider })}
      />

      {/* Customizable Settings Hub Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        initialTab={settingsInitialTab}
        settings={appSettings.settings}
        apiKeys={appSettings.apiKeys}
        serverGeminiConfigured={googleAuth.serverGeminiConfigured}
        onSetLanguage={appSettings.setLanguage}
        onUpdateAppearance={appSettings.updateAppearance}
        onUpdateExperience={appSettings.updateExperience}
        onUpdateAI={appSettings.updateAI}
        onResetAppearance={appSettings.resetAppearance}
        onResetAll={appSettings.resetAllSettings}
        onSaveApiKey={appSettings.setApiKey}
        onClearApiKey={appSettings.clearApiKey}
        onClearAllApiKeys={appSettings.clearAllApiKeys}
        onNotify={ledger.showToast}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        sortBy={sortBy}
        onSortChange={setSortBy}
        categorySystem={categorySystem}
        onCategorySystemChange={setCategorySystemMode}
        multiCategoryEnabled={multiCategoryEnabled}
        onMultiCategoryChange={setMultiCategoryMode}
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
        stremioIgnored={userSyncState.state.stremioIgnored}
        onIgnoreProposals={(updates, newAnimes) =>
          userSyncState.updateStremioIgnored(prev => mergeIgnoredStremioStore(prev, updates, newAnimes))
        }
        onClearIgnored={userSyncState.resetStremioIgnored}
        onDismissFingerprint={userSyncState.setStremioDismissedFingerprint}
        categorySystem={categorySystem}
        contentFilterAllowlist={userSyncState.state.contentFilterAllowlist}
        contentFilterBlocklist={userSyncState.state.contentFilterBlocklist}
      />

      {/* Recategorize Modal */}
      <RecategorizeModal
        isOpen={isRecategorizeOpen}
        onClose={() => setIsRecategorizeOpen(false)}
        animeList={animeList}
        categorySystem={categorySystem}
        contentFilterAllowlist={userSyncState.state.contentFilterAllowlist}
        contentFilterBlocklist={userSyncState.state.contentFilterBlocklist}
        onAllowAnilistId={id => {
          userSyncState.allowContentFilterAnilistId(id);
          void userSyncState.flushNow();
        }}
        onBlockAnilistId={id => {
          userSyncState.blockContentFilterAnilistId(id);
          void userSyncState.flushNow();
        }}
        onApplyCategories={async (approved, genresByAnimeId) => {
          const count = ledger.applyCategoryUpdates(approved, genresByAnimeId, categorySystem);
          if (count > 0) ledger.flushNow();
          return count;
        }}
      />

      {/* Add Anime Modal */}
      <AddAnimeModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddAnime={ledger.addAnime}
        categorySystem={categorySystem}
      />

      {/* Add Manga Modal */}
      <AddMangaModal
        isOpen={isAddMangaModalOpen}
        onClose={() => setIsAddMangaModalOpen(false)}
        onAddManga={mangaLedger.addManga}
        categorySystem={categorySystem}
      />

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label={t('nav.quickNav')}
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-purple-900/35 bg-slate-950/95 backdrop-blur-lg safe-pb"
      >
        <div className="grid grid-cols-5 items-stretch">
          <button
            type="button"
            onClick={() => setActiveSection('anime')}
            className={`min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
              activeSection === 'anime' ? 'text-purple-300 bg-purple-950/35' : 'text-slate-400'
            }`}
          >
            <Film className="h-4 w-4" />
            <span>{t('nav.anime')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('manga')}
            className={`min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
              activeSection === 'manga' ? 'text-purple-300 bg-purple-950/35' : 'text-slate-400'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            <span>{t('nav.manga')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('authors')}
            className={`min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
              activeSection === 'authors' ? 'text-purple-300 bg-purple-950/35' : 'text-slate-400'
            }`}
          >
            <Newspaper className="h-4 w-4" />
            <span>{t('nav.authorsShort')}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsStremioModalOpen(true)}
            className="relative min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-indigo-300 transition-colors hover:bg-indigo-950/30 cursor-pointer"
          >
            <Tv className="h-4 w-4" />
            <span>{t('nav.stremio')}</span>
            {stremioPendingCount > 0 && (
              <span className="absolute top-1.5 end-3 min-w-[16px] h-4 px-1 rounded-full bg-emerald-500 text-[9px] font-extrabold text-slate-950 flex items-center justify-center tabular-nums">
                {stremioPendingCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeSection === 'manga') setIsAddMangaModalOpen(true);
              else setIsAddModalOpen(true);
            }}
            className="min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-emerald-300 transition-colors hover:bg-emerald-950/25 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>{t('nav.add')}</span>
          </button>
        </div>
      </nav>

      {/* Persistent Desktop Footer */}
      <footer className="hidden md:block fixed bottom-0 inset-x-0 z-30 bg-slate-950/90 border-t border-purple-900/20 py-2.5 px-4 text-center text-slate-400 text-xs font-mono tabular-nums backdrop-blur-md">
        {t('app.footerSummary', { done: activeDoneCount, total: activeTotalCount, percent: globalPercent })}{' '}
        <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300">/</kbd>{' '}
        {t('app.footerShortcutHint')}
      </footer>
    </div>
    </I18nProvider>
  );
}
