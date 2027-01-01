import React, { useState } from 'react';
import { AnimeItem, AnimeCategory, AnimeStatus, CategorySystem, JikanAnimeResult, AnimeMetadataSource } from '../types';
import { STATUSES } from '../data/constants';
import {
  getAssignableCategoryList,
  getCategoryMeta,
  inferCategoryFromGenres,
  inferCategoryFromText,
  mapCategoryToLegacy,
  normalizeAnimeGenres,
} from '../lib/categories';
import { fetchAnimeByUrl, parseAnimeUrl, searchJikanAnimeList } from '../services/jikanApi';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { Search, Loader2, Sparkles, Plus, X } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface AddAnimeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddAnime: (anime: Omit<AnimeItem, 'id'>) => void;
  categorySystem?: CategorySystem;
}

export const AddAnimeModal: React.FC<AddAnimeModalProps> = ({
  isOpen,
  onClose,
  onAddAnime,
  categorySystem = 'expanded' as CategorySystem,
}) => {
  const { t, fmtNum } = useI18n();
  const [onlineQuery, setOnlineQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<JikanAnimeResult[]>([]);

  // Manual Form State
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [episodes, setEpisodes] = useState(0);
  const [episodeCountError, setEpisodeCountError] = useState<string | null>(null);
  const [episodeMinutes, setEpisodeMinutes] = useState<number | null>(null);
  const [mediaFormat, setMediaFormat] = useState<string | null>(null);
  const [watchedEps, setWatchedEps] = useState(0);
  const [category, setCategory] = useState<AnimeCategory>('misc');
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [importedFromOnline, setImportedFromOnline] = useState(false);
  const [inferredGenres, setInferredGenres] = useState<string[]>([]);
  const [status, setStatus] = useState<AnimeStatus>('watchlater');
  const [rating, setRating] = useState<string>('');
  const [synopsis, setSynopsis] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [globalRating, setGlobalRating] = useState<number | null>(null);
  const [malId, setMalId] = useState<number | null>(null);
  const [anilistId, setAnilistId] = useState<number | null>(null);
  const [metadataSource, setMetadataSource] = useState<AnimeMetadataSource | null>(null);

  useModalBehavior(isOpen, onClose);

  if (!isOpen) return null;

  const handleOnlineSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = onlineQuery.trim();
    if (!q) return;

    setIsSearching(true);
    try {
      if (parseAnimeUrl(q)) {
        const direct = await fetchAnimeByUrl(q);
        if (direct) {
          setSearchResults([direct]);
          handleSelectResult(direct);
          return;
        }
      }
      const results = await searchJikanAnimeList(q);
      setSearchResults(results);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectResult = (item: JikanAnimeResult) => {
    setName(item.nameAr || item.nameEn);
    setNameEn(item.nameEn);
    setEpisodes(item.episodes > 0 ? item.episodes : 0);
    setMediaFormat(item.format ?? null);
    setEpisodeCountError(null);
    setEpisodeMinutes(item.episodeMinutes ?? null);
    setCategory(
      inferCategoryFromGenres(item.genres, {
        title: `${item.nameAr || ''} ${item.nameEn || ''}`,
        synopsis: item.synopsis,
        year: item.year ?? null,
        tags: item.tags ?? null,
        fallback: 'misc',
        categorySystem,
      })
    );
    setCategoryTouched(false);
    setImportedFromOnline(true);
    setInferredGenres(normalizeAnimeGenres(item.genres));
    setSynopsis(item.synopsis || '');
    // MAL/AniList score is global, not personal rating
    setGlobalRating(item.rating ?? null);
    setMalId(item.malId ?? null);
    setAnilistId(item.anilistId ?? null);
    setMetadataSource(item.source ?? null);
    if (item.imageUrl) setImageUrl(item.imageUrl);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (!Number.isFinite(episodes) || episodes < 0) {
      setEpisodeCountError(t('addAnime.epsHint'));
      return;
    }

    const parsedRating = rating ? parseFloat(rating) : null;
    const safeEpisodes = Math.max(0, episodes);
    const finalWatched = safeEpisodes > 0
      ? Math.min(Math.max(0, status === 'done' ? safeEpisodes : watchedEps), safeEpisodes)
      : Math.max(0, watchedEps);

    const rawFinal: AnimeCategory =
      categoryTouched || importedFromOnline
        ? category
        : inferCategoryFromText(`${name} ${nameEn} ${synopsis}`, 'misc', categorySystem);
    const cleanGenres = normalizeAnimeGenres(inferredGenres);
    const mappedLegacy = categorySystem === 'legacy' ? mapCategoryToLegacy(rawFinal, cleanGenres) : null;
    const finalCategory: AnimeCategory =
      categorySystem === 'legacy' && rawFinal !== 'secret'
        ? mappedLegacy === 'watchlater' || mappedLegacy === 'secret'
          ? 'misc'
          : mappedLegacy || 'misc'
        : rawFinal || 'misc';

    onAddAnime({
      name: name.trim(),
      nameEn: nameEn.trim() || name.trim(),
      episodes: safeEpisodes,
      mediaFormat,
      episodeMinutes,
      watchedEps: finalWatched,
      category: finalCategory,
      ...(cleanGenres.length > 0 ? { genres: cleanGenres } : {}),
      status,
      rating: parsedRating === null || isNaN(parsedRating) ? null : Math.min(10, Math.max(0, parsedRating)),
      globalRating,
      malId,
      anilistId,
      metadataSource,
      synopsis: synopsis.trim() || t('addAnime.manualSynopsisFallback'),
      episodeStopped: null,
      imageUrl: imageUrl || null,
    });

    // Reset & Close
    setName('');
    setNameEn('');
    setEpisodes(0);
    setEpisodeCountError(null);
    setEpisodeMinutes(null);
    setMediaFormat(null);
    setWatchedEps(0);
    setCategory('misc');
    setCategoryTouched(false);
    setImportedFromOnline(false);
    setInferredGenres([]);
    setStatus('watchlater');
    setRating('');
    setSynopsis('');
    setImageUrl('');
    setGlobalRating(null);
    setMalId(null);
    setAnilistId(null);
    setMetadataSource(null);
    setOnlineQuery('');
    setSearchResults([]);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('addAnime.title')}
    >
      <div
        className="flex max-h-[92dvh] sm:max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-purple-500/30 bg-slate-900 shadow-2xl animate-sheetUp sm:animate-fadeIn"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 sm:px-5 sm:py-4 shrink-0 bg-slate-900">
          <div className="flex items-center gap-2 text-purple-300 text-sm font-semibold min-w-0">
            <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-purple-400 shrink-0" />
            <span className="truncate">{t('addAnime.titleFull')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="touch-btn inline-flex items-center justify-center text-slate-400 hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-800 transition-all cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          {/* Section 1: Online Search */}
          <div className="bg-slate-950/60 p-3.5 sm:p-4 rounded-xl border border-slate-800 space-y-3">
            <label className="text-xs text-slate-300 font-medium block">
              {t('addAnime.searchLabel')}
            </label>
            <form onSubmit={handleOnlineSearch} className="flex gap-2">
              <input
                type="text"
                value={onlineQuery}
                onChange={e => setOnlineQuery(e.target.value)}
                placeholder={t('addAnime.searchPlaceholder')}
                className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-base sm:text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-purple-500"
              />
              <button
                type="submit"
                disabled={isSearching}
                className="touch-btn bg-purple-600 hover:bg-purple-500 text-white px-3.5 py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1 transition-all disabled:opacity-50 cursor-pointer shrink-0"
              >
                {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>{t('addAnime.searchBtn')}</span>
              </button>
            </form>

            {searchResults.length > 0 && (
              <div className="space-y-2 mt-3 max-h-48 overflow-y-auto overscroll-contain pe-1">
                <div className="text-[11px] text-purple-400 font-semibold">{t('addAnime.importHint')}</div>
                {searchResults.map((res, i) => (
                  <div
                    key={i}
                    onClick={() => handleSelectResult(res)}
                    className="flex items-center gap-3 p-2.5 bg-slate-900/90 hover:bg-purple-900/20 border border-slate-800 rounded-lg cursor-pointer transition-all"
                  >
                    {res.imageUrl && (
                      <img src={res.imageUrl} alt={res.nameEn} width={32} height={40} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-8 h-10 object-cover rounded shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-slate-200 truncate">{res.nameEn}</div>
                      <div className="text-[11px] text-slate-400">{res.episodes > 0 ? t('online.epsCount', { count: fmtNum(res.episodes) }) : t('addAnime.epsHintUnknown')} • ★{res.rating || 'N/A'} {res.source ? `• ${t('card.source')} ${res.source}` : ''}</div>
                    </div>
                    <span className="text-xs text-purple-400 font-medium bg-purple-950 px-2 py-1 rounded shrink-0">{t('addAnime.importBtn')}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 2: Main Form */}
          <form id="add-anime-form" onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addAnime.nameArLabel')}</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder={t('addAnime.nameArPlaceholder')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-base sm:text-xs text-slate-100 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addAnime.nameEnLabel')} (English Title)</label>
                <input
                  type="text"
                  value={nameEn}
                  onChange={e => setNameEn(e.target.value)}
                  placeholder="English title..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-base sm:text-xs text-slate-100 font-mono focus:outline-none focus:border-purple-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addAnime.categoryLabel')}</label>
                <select
                  value={category}
                  onChange={e => {
                    setCategory(e.target.value as AnimeCategory);
                    setCategoryTouched(true);
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-base sm:text-xs text-slate-100 focus:outline-none"
                >
                  {Array.from(new Set([...getAssignableCategoryList([category], categorySystem), 'misc'])).map(cKey => {
                    const cMeta = getCategoryMeta(cKey);
                    return (
                      <option key={cKey} value={cKey}>{cMeta.icon} {cMeta.label}</option>
                    );
                  })}
                </select>
                {inferredGenres.length > 0 && !categoryTouched && (
                  <p className="mt-1 text-[9px] leading-tight text-purple-300/90">
                    {inferredGenres.slice(0, 3).join(', ')}
                  </p>
                )}
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addAnime.statusLabel')}</label>
                <select
                  value={status}
                  onChange={e => setStatus(e.target.value as AnimeStatus)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-base sm:text-xs text-slate-100 focus:outline-none"
                >
                  {Object.entries(STATUSES).map(([sKey, sMeta]) => (
                    <option key={sKey} value={sKey}>{sMeta.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addAnime.totalEpsLabel')}</label>
                {episodeCountError && <p role="alert" className="mb-2 text-[10px] leading-relaxed text-amber-300">{episodeCountError}</p>}
                <input
                  type="number"
                  min={0}
                  value={episodes}
                  onChange={e => {
                    const value = parseInt(e.target.value, 10);
                    const safeValue = Number.isFinite(value) ? value : 0;
                    setEpisodes(Math.max(0, safeValue));
                    setEpisodeCountError(null);
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-base sm:text-xs text-slate-100 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addAnime.watchedEpsLabel')}</label>
                <input
                  type="number"
                  min={0}
                  max={episodes > 0 ? episodes : undefined}
                  value={watchedEps}
                  onChange={e => {
                    const value = parseInt(e.target.value, 10);
                    setWatchedEps(Number.isFinite(value) ? Math.max(0, value) : 0);
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-base sm:text-xs text-slate-100 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addAnime.ratingLabel')}</label>
                <input
                  type="number"
                  step="0.1"
                  min="1"
                  max="10"
                  value={rating}
                  onChange={e => setRating(e.target.value)}
                  placeholder="1 - 10"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-base sm:text-xs text-slate-100 font-mono focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-300 block mb-1">{t('addAnime.synopsisLabel')}</label>
              <textarea
                rows={2}
                value={synopsis}
                onChange={e => setSynopsis(e.target.value)}
                placeholder={t('addAnime.synopsisPlaceholder')}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-base sm:text-xs text-slate-100 focus:outline-none focus:border-purple-500"
              />
            </div>
          </form>
        </div>

        <div className="shrink-0 flex justify-end gap-2 border-t border-slate-800 bg-slate-950/95 px-4 sm:px-5 py-3 safe-pb">
          <button
            type="button"
            onClick={onClose}
            className="touch-btn px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium transition-all cursor-pointer"
          >
            {t('card.cancel')}
          </button>
          <button
            type="submit"
            form="add-anime-form"
            className="touch-btn px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-lg shadow-purple-600/30 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('addAnime.submitBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
