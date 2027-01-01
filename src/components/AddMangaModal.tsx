import React, { useState } from 'react';
import { BookOpen, Loader2, Plus, Search, X } from 'lucide-react';
import {
  AnimeCategory,
  AnimeMetadataSource,
  AnimeStatus,
  CategorySystem,
  MangaAuthorInfo,
  MangaSearchResult,
  NewManga,
} from '../types';
import { STATUSES } from '../data/constants';
import {
  getAssignableCategoryList,
  getCategoryMeta,
  inferCategoryFromGenres,
  inferCategoryFromText,
  mapCategoryToLegacy,
} from '../lib/categories';
import { searchManga } from '../services/mangaApi';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { useI18n } from '../lib/i18n';

interface AddMangaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddManga: (manga: NewManga) => void;
  categorySystem?: CategorySystem;
}

export const AddMangaModal: React.FC<AddMangaModalProps> = ({
  isOpen,
  onClose,
  onAddManga,
  categorySystem = 'expanded' as CategorySystem,
}) => {
  const { t, fmtNum } = useI18n();
  const [onlineQuery, setOnlineQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<MangaSearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameJp, setNameJp] = useState<string | null>(null);
  const [chapters, setChapters] = useState(0);
  const [volumes, setVolumes] = useState<number | null>(null);
  const [readChapters, setReadChapters] = useState(0);
  const [category, setCategory] = useState<AnimeCategory>('misc');
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [importedFromOnline, setImportedFromOnline] = useState(false);
  const [status, setStatus] = useState<AnimeStatus>('watchlater');
  const [rating, setRating] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [globalRating, setGlobalRating] = useState<number | null>(null);
  const [malId, setMalId] = useState<number | null>(null);
  const [anilistId, setAnilistId] = useState<number | null>(null);
  const [mediaFormat, setMediaFormat] = useState<string | null>(null);
  const [publishingStatus, setPublishingStatus] = useState<string | null>(null);
  const [authors, setAuthors] = useState<MangaAuthorInfo[]>([]);
  const [metadataSource, setMetadataSource] = useState<AnimeMetadataSource | null>(null);

  useModalBehavior(isOpen, onClose);

  if (!isOpen) return null;

  const resetForm = () => {
    setName('');
    setNameEn('');
    setNameJp(null);
    setChapters(0);
    setVolumes(null);
    setReadChapters(0);
    setCategory('misc');
    setCategoryTouched(false);
    setImportedFromOnline(false);
    setStatus('watchlater');
    setRating('');
    setSynopsis('');
    setImageUrl('');
    setGlobalRating(null);
    setMalId(null);
    setAnilistId(null);
    setMediaFormat(null);
    setPublishingStatus(null);
    setAuthors([]);
    setMetadataSource(null);
    setOnlineQuery('');
    setSearchResults([]);
    setSearchError(null);
  };

  const handleOnlineSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = onlineQuery.trim();
    if (!q) return;
    setIsSearching(true);
    setSearchError(null);
    try {
      const results = await searchManga(q);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError(t('addManga.noResults'));
      }
    } catch {
      setSearchError(t('addManga.searchError'));
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectResult = (item: MangaSearchResult) => {
    setName(item.nameAr || item.nameEn);
    setNameEn(item.nameEn);
    setNameJp(item.nameJp ?? null);
    setChapters(item.chapters > 0 ? item.chapters : 0);
    setVolumes(item.volumes ?? null);
    setGlobalRating(item.rating ?? null);
    setCategory(
      inferCategoryFromGenres(item.genres, {
        title: `${item.nameAr || ''} ${item.nameEn || ''}`,
        synopsis: item.synopsis,
        year: item.year ?? null,
        fallback: 'misc',
        categorySystem,
      })
    );
    setCategoryTouched(false);
    setImportedFromOnline(true);
    setSynopsis(item.synopsis || '');
    setImageUrl(item.imageUrl || '');
    setMalId(item.malId ?? null);
    setAnilistId(item.anilistId ?? null);
    setMediaFormat(item.format ?? null);
    setPublishingStatus(item.status ?? null);
    setAuthors(Array.isArray(item.authors) ? item.authors : []);
    setMetadataSource(item.source ?? 'AniList');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const safeTotal = Math.max(0, Math.trunc(Number(chapters) || 0));
    const safeRead =
      status === 'done' && safeTotal > 0
        ? safeTotal
        : safeTotal > 0
          ? Math.min(safeTotal, Math.max(0, Math.trunc(Number(readChapters) || 0)))
          : Math.max(0, Math.trunc(Number(readChapters) || 0));

    const trimmedRating = rating.trim();
    const parsedRating = trimmedRating ? parseFloat(trimmedRating) : null;
    const safeRating =
      parsedRating !== null && Number.isFinite(parsedRating)
        ? Math.round(Math.min(10, Math.max(0, parsedRating)) * 10) / 10
        : null;

    const rawFinal: AnimeCategory =
      categoryTouched || importedFromOnline
        ? category
        : inferCategoryFromText(`${name} ${nameEn} ${synopsis}`, 'misc', categorySystem);
    const mappedLegacy = categorySystem === 'legacy' ? mapCategoryToLegacy(rawFinal) : null;
    const finalCategory: AnimeCategory =
      categorySystem === 'legacy' && rawFinal !== 'secret'
        ? mappedLegacy === 'watchlater' || mappedLegacy === 'secret'
          ? 'misc'
          : mappedLegacy || 'misc'
        : rawFinal || 'misc';

    onAddManga({
      name: name.trim(),
      nameEn: nameEn.trim() || name.trim(),
      nameJp,
      status,
      category: finalCategory,
      rating: safeRating,
      globalRating,
      chapters: safeTotal,
      readChapters: safeRead,
      volumes,
      synopsis: synopsis.trim() || t('addAnime.manualSynopsisFallback'),
      chapterStopped:
        status === 'done'
          ? null
          : safeRead > 0
            ? t('card.stoppedAtCh', { num: safeRead })
            : null,
      imageUrl: imageUrl || null,
      malId,
      anilistId,
      mediaFormat,
      publishingStatus,
      authors,
      metadataSource,
    });

    resetForm();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('addManga.title')}
    >
      <div
        className="flex max-h-[92dvh] sm:max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-purple-500/30 bg-slate-900 shadow-2xl animate-sheetUp sm:animate-fadeIn"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 sm:px-5 sm:py-4 shrink-0 bg-slate-900">
          <div className="flex items-center gap-2 text-purple-300 text-sm font-semibold min-w-0">
            <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-purple-400 shrink-0" />
            <span className="truncate">{t('addManga.titleFull')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="touch-btn inline-flex items-center justify-center text-slate-400 hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          <div className="bg-slate-950/60 p-3.5 sm:p-4 rounded-xl border border-slate-800 space-y-3">
            <label className="text-xs text-slate-300 font-medium block">
              {t('addManga.searchLabel')}
            </label>
            <form onSubmit={handleOnlineSearch} className="flex gap-2">
              <input
                type="text"
                value={onlineQuery}
                onChange={e => setOnlineQuery(e.target.value)}
                placeholder={t('addManga.searchPlaceholder')}
                className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-base sm:text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-purple-500"
              />
              <button
                type="submit"
                disabled={isSearching}
                className="touch-btn bg-purple-600 hover:bg-purple-500 text-white px-3.5 py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>{t('addManga.searchBtn')}</span>
              </button>
            </form>

            {searchError && <p className="text-[11px] text-amber-300">{searchError}</p>}

            {searchResults.length > 0 && (
              <div className="space-y-2 mt-3 max-h-48 overflow-y-auto overscroll-contain pe-1">
                <div className="text-[11px] text-purple-400 font-semibold">{t('addManga.importHint')}</div>
                {searchResults.map((res, i) => (
                  <div
                    key={`${res.anilistId ?? res.malId ?? i}`}
                    onClick={() => handleSelectResult(res)}
                    className="flex items-center gap-3 p-2.5 bg-slate-900/90 hover:bg-purple-900/20 border border-slate-800 rounded-lg cursor-pointer transition-all"
                  >
                    {res.imageUrl && (
                      <img src={res.imageUrl} alt={res.nameEn} width={32} height={40} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-8 h-10 object-cover rounded shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-slate-200 truncate">{res.nameEn}</div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {res.chapters > 0 ? t('addManga.chaptersLabel', { count: fmtNum(res.chapters) }) : t('addManga.ongoingUnknown')}
                        {res.rating != null ? ` • ★${res.rating}` : ''}
                        {res.authors && res.authors.length > 0 ? ` • ✍️ ${res.authors.map(a => a.nameEn).join(', ')}` : ''}
                      </div>
                    </div>
                    <span className="text-[11px] text-purple-300 font-medium bg-purple-950 px-2.5 py-1 rounded shrink-0">
                    {t('addManga.importBtn')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form id="add-manga-form" onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addManga.nameArLabel')}</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder={t('addManga.nameArPlaceholder')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-base sm:text-xs text-slate-100 focus:outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addManga.nameEnLabel')}</label>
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
                <label className="text-xs text-slate-300 block mb-1">{t('addManga.categoryLabel')}</label>
                <select
                  value={category}
                  onChange={e => {
                    setCategory(e.target.value as AnimeCategory);
                    setCategoryTouched(true);
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-base sm:text-xs text-slate-100 focus:outline-none"
                >
                  {Array.from(new Set([...getAssignableCategoryList([category], categorySystem), 'misc'])).map(cKey => {
                    const cMeta = getCategoryMeta(cKey);
                    return (
                      <option key={cKey} value={cKey}>{cMeta.icon} {cMeta.label}</option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addManga.statusLabel')}</label>
                <select
                  value={status}
                  onChange={e => setStatus(e.target.value as AnimeStatus)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-base sm:text-xs text-slate-100 focus:outline-none"
                >
                  {Object.entries(STATUSES).map(([sKey, sMeta]) => (
                    <option key={sKey} value={sKey}>{sMeta.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addManga.totalChaptersLabel')}</label>
                <input
                  type="number"
                  min={0}
                  value={chapters}
                  onChange={e => setChapters(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-base sm:text-xs text-slate-100 font-mono focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addManga.ratingLabel')}</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="10"
                  value={rating}
                  onChange={e => setRating(e.target.value)}
                  placeholder={t('addManga.ratingPlaceholder')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-base sm:text-xs text-slate-100 font-mono focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addManga.readChaptersLabel')}</label>
                <input
                  type="number"
                  min={0}
                  value={readChapters}
                  onChange={e => setReadChapters(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-base sm:text-xs text-slate-100 font-mono focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">{t('addManga.authorsLabel')}</label>
                <div className="min-h-[34px] rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-[11px] text-slate-300 flex flex-wrap gap-1 items-center">
                  {authors.length > 0
                    ? authors.map((a, i) => (
                        <span key={i} className="rounded bg-slate-800 px-1.5 py-0.5">
                          {a.nameEn}{a.nameJp ? ` (${a.nameJp})` : ''}
                        </span>
                      ))
                    : <span className="text-slate-500">{t('addManga.authorsAutoHint')}</span>}
                </div>
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-300 block mb-1">{t('addManga.synopsisLabel')}</label>
              <textarea
                rows={2}
                value={synopsis}
                onChange={e => setSynopsis(e.target.value)}
                placeholder={t('addManga.synopsisPlaceholder')}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-base sm:text-xs text-slate-100 focus:outline-none focus:border-purple-500"
              />
            </div>
          </form>
        </div>

        <div className="shrink-0 flex justify-end gap-2 border-t border-slate-800 bg-slate-950/95 px-4 sm:px-5 py-3 safe-pb">
          <button
            type="button"
            onClick={onClose}
            className="touch-btn px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium cursor-pointer"
          >
            {t('card.cancel')}
          </button>
          <button
            type="submit"
            form="add-manga-form"
            className="touch-btn px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-lg shadow-purple-600/30 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('addManga.submitBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
