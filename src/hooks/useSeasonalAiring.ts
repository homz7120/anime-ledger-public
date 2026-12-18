import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AiringMediaItem, fetchAiringSeason, isDeviantOrAdultAnime } from '../services/anilist';

const CACHE_KEY = 'anime_seasonal_airing_cache_v4_clean';
const CACHE_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours

export const GENRE_METAS: Record<string, { ar: string; icon: string }> = {
  Action: { ar: 'أكشن', icon: '⚔️' },
  Adventure: { ar: 'مغامرات', icon: '🗺️' },
  Comedy: { ar: 'كوميديا', icon: '😂' },
  Drama: { ar: 'دراما', icon: '🎭' },
  Fantasy: { ar: 'خيال', icon: '✨' },
  Romance: { ar: 'رومانسي', icon: '💖' },
  'Slice of Life': { ar: 'شريحة من الحياة', icon: '🍃' },
  Mystery: { ar: 'غموض', icon: '🔍' },
  'Sci-Fi': { ar: 'خيال علمي', icon: '🚀' },
  Supernatural: { ar: 'خارق للطبيعة', icon: '🔮' },
  Sports: { ar: 'رياضي', icon: '⚽' },
  Music: { ar: 'موسيقى', icon: '🎵' },
  Psychological: { ar: 'نفسي', icon: '🧠' },
  Thriller: { ar: 'إثارة وتشويق', icon: '⚡' },
};

export const WEEK_DAYS: Array<{ id: number; label: string; short: string }> = [
  { id: 6, label: 'السبت', short: 'السبت' },
  { id: 0, label: 'الأحد', short: 'الأحد' },
  { id: 1, label: 'الإثنين', short: 'الإثنين' },
  { id: 2, label: 'الثلاثاء', short: 'الثلاثاء' },
  { id: 3, label: 'الأربعاء', short: 'الأربعاء' },
  { id: 4, label: 'الخميس', short: 'الخميس' },
  { id: 5, label: 'الجمعة', short: 'الجمعة' },
];

const FORBIDDEN_GENRES = new Set(['ecchi', 'hentai', 'erotica', 'adult', 'smut', 'yaoi']);

interface CachePayload {
  timestamp: number;
  items: AiringMediaItem[];
}

export function useSeasonalAiring() {
  const [items, setItems] = useState<AiringMediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [selectedDay, setSelectedDay] = useState<number | 'all'>('all');
  const [source, setSource] = useState<'anilist' | 'kitsu'>('anilist');
  const abortRef = useRef<AbortController | null>(null);

  // Load from local cache on mount
  useEffect(() => {
    try {
      const cachedStr = localStorage.getItem(CACHE_KEY);
      if (cachedStr) {
        const payload: CachePayload = JSON.parse(cachedStr);
        if (Array.isArray(payload.items) && payload.items.length > 0) {
          const safeItems = payload.items.filter(
            it => !isDeviantOrAdultAnime(it.genres, it.titleEn, it.synopsis)
          );
          setItems(safeItems);
          if (Date.now() - payload.timestamp < CACHE_TTL_MS) {
            return;
          }
        }
      }
    } catch {
      // Ignore cache parse errors
    }

    loadAiring();
  }, []);

  const loadAiring = useCallback(async (search?: string, genre?: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const res = await fetchAiringSeason({
        search: search || undefined,
        genre: genre && genre !== 'all' ? genre : undefined,
        perPage: search ? 30 : 50,
        signal: controller.signal,
      });

      // فلترة مشددة في الخلفية لضمان استبعاد أي محتوى منحرف
      const safeItems = res.items.filter(
        it => !isDeviantOrAdultAnime(it.genres, it.titleEn, it.synopsis)
      );

      setItems(safeItems);
      setSource(res.source);

      if (!search && (!genre || genre === 'all') && safeItems.length > 0) {
        try {
          const payload: CachePayload = { timestamp: Date.now(), items: safeItems };
          localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
        } catch {
          // Ignore quota errors
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'تعذر جلب أنميات الموسم الحالي');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Debounced search when query changes
  useEffect(() => {
    const timer = setTimeout(() => {
      loadAiring(searchQuery.trim(), selectedGenre);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchQuery, loadAiring]);

  const handleSelectGenre = useCallback((genre: string) => {
    setSelectedGenre(genre);
    if (!searchQuery.trim()) {
      loadAiring(undefined, genre);
    }
  }, [searchQuery, loadAiring]);

  // Clean available genres (excluding deviant ones)
  const availableGenres = useMemo(() => {
    const set = new Set<string>();
    items.forEach(it => {
      it.genres.forEach(g => {
        if (!FORBIDDEN_GENRES.has(g.toLowerCase())) {
          set.add(g);
        }
      });
    });

    return Array.from(set)
      .filter(g => !FORBIDDEN_GENRES.has(g.toLowerCase()))
      .sort((a, b) => a.localeCompare(b));
  }, [items]);

  // Daily distribution count
  const dayCounts = useMemo(() => {
    const counts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    items.forEach(it => {
      if (it.airingAt) {
        const d = new Date(it.airingAt * 1000).getDay();
        counts[d] = (counts[d] || 0) + 1;
      }
    });
    return counts;
  }, [items]);

  // Filter items by genre & day
  const filteredItems = useMemo(() => {
    return items.filter(it => {
      // Genre filter
      if (selectedGenre !== 'all') {
        const match = it.genres.some(g => g.toLowerCase() === selectedGenre.toLowerCase());
        if (!match) return false;
      }
      // Day filter
      if (selectedDay !== 'all') {
        if (!it.airingAt) return false;
        const d = new Date(it.airingAt * 1000).getDay();
        if (d !== selectedDay) return false;
      }
      return true;
    });
  }, [items, selectedGenre, selectedDay]);

  return {
    items: filteredItems,
    rawItems: items,
    allItemsCount: items.length,
    dayCounts,
    selectedDay,
    setSelectedDay,
    loading,
    error,
    searchQuery,
    setSearchQuery,
    selectedGenre,
    setSelectedGenre: handleSelectGenre,
    availableGenres,
    source,
    refresh: () => loadAiring(searchQuery.trim(), selectedGenre),
  };
}
