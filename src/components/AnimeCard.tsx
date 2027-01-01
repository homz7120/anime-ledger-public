import React, { useEffect, useMemo, useState } from 'react';
import { AnimeItem, AnimeSeasonProgress, AnimeStatus } from '../types';
import { STATUSES } from '../data/constants';
import { getCategoryMeta, normalizeAnimeGenres } from '../lib/categories';
import { getAnimeMetadata } from '../data/preWatchMetadata';
import { describeSeasonInfo, isNewsworthy, KIND_LABELS } from '../lib/seasons';
import { useI18n } from '../lib/i18n';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Edit3,
  ExternalLink,
  Flame,
  Globe,
  Layers,
  Loader2,
  Minus,
  Pin,
  PlusCircle,
  Radio,
  RefreshCw,
  Star,
  Trash2,
  X,
} from 'lucide-react';

interface AnimeCardProps {
  anime: AnimeItem;
  onUpdateEpisode: (id: number, eps: number) => void;
  onUpdateStatus: (id: number, status: AnimeStatus) => void;
  onUpdateRating: (id: number, rating: number | null) => void;
  onDeleteAnime: (id: number) => void;
  onCheckSeason?: (id: number) => void;
  onSaveSeasonProgress?: (id: number, parts: AnimeSeasonProgress[]) => void;
  isCheckingSeason?: boolean;
  isPinned?: boolean;
  onTogglePin?: (id: number) => void;
  showGlobalRatings?: boolean;
  showPersonalRatings?: boolean;
  showGenrePills?: boolean;
  hideSpoilers?: boolean;
  blurSecretTitles?: boolean;
  confirmBeforeDelete?: boolean;
}

const SEASON_BADGE_COLORS: Record<string, string> = {
  airing: '#34d399',
  upcoming: '#38bdf8',
  announced: '#a78bfa',
  hiatus: '#f87171',
};

const AnimeCardComponent: React.FC<AnimeCardProps> = ({
  anime,
  onUpdateEpisode,
  onUpdateStatus,
  onUpdateRating,
  onDeleteAnime,
  onCheckSeason,
  onSaveSeasonProgress,
  isCheckingSeason = false,
  isPinned = false,
  onTogglePin,
  showGlobalRatings = true,
  showPersonalRatings = true,
  showGenrePills = true,
  hideSpoilers = false,
  blurSecretTitles = true,
  confirmBeforeDelete = true,
}) => {
  const { t, statusLabel, categoryLabel, fmtNum } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [showSeasons, setShowSeasons] = useState(false);
  const [editingRating, setEditingRating] = useState(false);
  const [ratingDraft, setRatingDraft] = useState<string>('');
  const [showPreWatchDetails, setShowPreWatchDetails] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [spoilerRevealed, setSpoilerRevealed] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const statusMeta = STATUSES[anime.status] || STATUSES.watchlater;
  const isSecret = anime.category === 'secret';
  const isUnwatched = anime.status === 'watchlater' || anime.status === 'upcoming';
  const shouldHideSynopsis = hideSpoilers && isUnwatched && !spoilerRevealed;
  const genreSlugs = useMemo(
    () => (isSecret ? [] : normalizeAnimeGenres(anime.genres)),
    [isSecret, anime.genres]
  );

  const watched = Math.max(0, anime.watchedEps || 0);
  const total = Math.max(0, Number(anime.episodes) || 0);
  const progressPercent = total > 0 ? Math.min(100, Math.round((watched / total) * 100)) : 0;

  const [watchedDraft, setWatchedDraft] = useState<string>(() => String(watched));
  useEffect(() => {
    setWatchedDraft(String(watched));
  }, [watched]);

  useEffect(() => {
    setImgFailed(false);
  }, [anime.imageUrl]);

  const commitWatchedDraft = () => {
    const trimmed = watchedDraft.trim();
    if (!trimmed) {
      setWatchedDraft(String(watched));
      return;
    }
    const val = parseInt(trimmed, 10);
    if (!Number.isFinite(val)) {
      setWatchedDraft(String(watched));
      return;
    }
    const clamped = Math.max(0, total > 0 ? Math.min(total, val) : val);
    setWatchedDraft(String(clamped));
    if (clamped !== watched) {
      onUpdateEpisode(anime.id, clamped);
    }
  };

  // Compute strictly separate Global & Personal ratings
  const meta = useMemo(() => getAnimeMetadata(anime), [anime]);
  const globalScore = anime.globalRating ?? meta.globalRating;
  const personalScore = (anime.rating !== null && anime.rating !== undefined) ? `${anime.rating}/10` : null;
  const watchQuery = encodeURIComponent(anime.nameEn || anime.name);

  const handleSaveRating = () => {
    const trimmed = ratingDraft.trim();
    if (!trimmed) {
      onUpdateRating(anime.id, null);
      setEditingRating(false);
      return;
    }
    const val = parseFloat(trimmed);
    if (!Number.isFinite(val)) return;
    const normalized = Math.round(Math.min(10, Math.max(0, val)) * 10) / 10;
    onUpdateRating(anime.id, normalized);
    setEditingRating(false);
  };

  const handleIncrementEpisode = (e: React.MouseEvent) => {
    e.stopPropagation();
    onUpdateEpisode(anime.id, watched + 1);
  };

  const handleDecrementEpisode = (e: React.MouseEvent) => {
    e.stopPropagation();
    onUpdateEpisode(anime.id, Math.max(0, watched - 1));
  };

  return (
    <div
      onClick={() => setExpanded(!expanded)}
      className="app-card card-cv flex flex-col justify-between bg-purple-900/5 hover:bg-purple-900/15 border border-purple-900/20 hover:border-purple-500/40 rounded-xl p-3.5 sm:p-4 transition-colors duration-200 cursor-pointer shadow-sm group relative"
    >
      <div className="flex items-start gap-3">
        {/* Thumbnail Image */}
        {anime.imageUrl && !imgFailed ? (
          <img
            src={anime.imageUrl}
            alt={anime.name}
            width={56}
            height={80}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-14 h-20 object-cover rounded-lg border border-slate-700/70 shadow-sm shrink-0 bg-slate-900"
          />
        ) : (
          <div
            className="flex w-14 h-20 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/80 shrink-0 text-lg select-none"
            style={{ color: statusMeta.color }}
            title={statusLabel(anime.status)}
          >
            {statusMeta.dot}
          </div>
        )}

        {/* Core Metadata & Dual Ratings */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 dir="auto" className="text-xs sm:text-sm font-semibold text-slate-100 leading-snug line-clamp-2 min-w-0">
              {isSecret ? (
                <span className={`inline-flex items-center gap-1.5 text-slate-400 ${blurSecretTitles ? 'blur-xs hover:blur-none transition-all' : ''}`}>
                  <span>🔒</span> {anime.name}
                </span>
              ) : (
                anime.name
              )}
            </h3>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                setExpanded(prev => !prev);
              }}
              aria-label={expanded ? t('card.collapse') : t('card.expand')}
              aria-expanded={expanded}
              className="shrink-0 rounded-lg p-1 text-slate-500 hover:bg-slate-800/70 hover:text-slate-200 cursor-pointer"
            >
              {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          {/* ISOLATED RATING BADGES */}
          <div className="flex items-center gap-1.5 flex-wrap mt-1">
            {showGlobalRatings && (
              <span
                dir="ltr"
                className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-mono font-semibold text-amber-300 bg-amber-950/40 border border-amber-500/30 px-1.5 py-0.5 rounded shadow-xs tabular-nums"
                title={t('card.global')}
              >
                <Globe className="w-2.5 h-2.5 text-amber-400" />
                <span>★ {globalScore.toFixed(1)}/10</span>
                <span className="text-[9px] text-amber-400/70 font-sans hidden sm:inline">({t('card.global')})</span>
              </span>
            )}

            {anime.metadataSource && (
              <span
                className="inline-flex items-center gap-1 text-[9px] font-medium text-cyan-200 bg-cyan-950/40 border border-cyan-700/30 px-1.5 py-0.5 rounded"
                dir="ltr"
              >
                {t('card.source')} {anime.metadataSource}
              </span>
            )}

            {showPersonalRatings && personalScore && (
              <span
                dir="ltr"
                className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-mono font-semibold text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 px-1.5 py-0.5 rounded shadow-xs tabular-nums"
                title={t('card.personal')}
              >
                <Star className="w-2.5 h-2.5 fill-emerald-400 text-emerald-400" />
                <span>{personalScore}</span>
                <span className="text-[9px] text-emerald-400/70 font-sans hidden sm:inline">({t('card.personal')})</span>
              </span>
            )}
          </div>

          <div className="text-[11px] text-slate-400 font-mono truncate mt-1 tabular-nums">
            <span dir="auto">{anime.nameEn}</span> •{' '}
            <span dir="ltr">({fmtNum(watched)} / {total > 0 ? fmtNum(total) : t('card.unknown')} {t('card.episode')})</span>
            {anime.releasedEpisodes != null && total > 0 && anime.releasedEpisodes < total && (
              <span className="text-cyan-400/90 ms-1.5">• {t('card.released')} {anime.releasedEpisodes}</span>
            )}
          </div>

          {!isSecret && showGenrePills && genreSlugs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 mt-1.5" aria-label={t('card.genres')}>
              {(expanded ? genreSlugs : genreSlugs.slice(0, 3)).map(slug => {
                const gMeta = getCategoryMeta(slug);
                return (
                  <span
                    key={slug}
                    className="inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium leading-none"
                    style={{
                      color: gMeta.hex,
                      borderColor: `${gMeta.hex}45`,
                      backgroundColor: `${gMeta.hex}18`,
                    }}
                  >
                    {categoryLabel(slug)}
                  </span>
                );
              })}
              {!expanded && genreSlugs.length > 3 && (
                <span className="inline-flex items-center rounded-md border border-slate-700 bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 leading-none" dir="ltr">
                  +{genreSlugs.length - 3}
                </span>
              )}
            </div>
          )}

          {anime.seasonInfo && isNewsworthy(anime.seasonInfo) && (
            <div className="mt-1.5">
              <span
                className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md border"
                style={{
                  color: SEASON_BADGE_COLORS[anime.seasonInfo.kind] || '#38bdf8',
                  borderColor: `${SEASON_BADGE_COLORS[anime.seasonInfo.kind] || '#38bdf8'}45`,
                  backgroundColor: `${SEASON_BADGE_COLORS[anime.seasonInfo.kind] || '#38bdf8'}15`,
                }}
              >
                <Radio className="w-2.5 h-2.5" />
                <span>{KIND_LABELS[anime.seasonInfo.kind] || anime.seasonInfo.kind}</span>
              </span>
            </div>
          )}

          {/* Mini progress bar */}
          <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden mt-2.5">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${progressPercent}%`,
                backgroundColor: statusMeta.color,
              }}
            />
          </div>
        </div>
      </div>

      {/* Expandable inline seasons breakdown */}
      {(anime.seasonProgress?.length ?? 0) > 1 && showSeasons && (
        <ul
          onClick={e => e.stopPropagation()}
          className="mt-2.5 space-y-1.5 border-t border-slate-800/70 pt-2.5 text-[11px] text-slate-300"
        >
          {anime.seasonProgress!.map((s, i) => {
            const t = s.episodes || s.releasedEpisodes || 0;
            const w = s.watchedEpisodes || 0;
            const pct = t > 0 ? Math.min(100, Math.round((w / t) * 100)) : 0;
            const isExcluded = s.includeInSeriesTotal === false;
            const isUnreleased = s.releasedEpisodes === 0 || s.status === 'NOT_YET_RELEASED';
            const seasonDone = !isUnreleased && t > 0 && w >= t;
            const maxAllowed =
              s.status === 'RELEASING' && s.releasedEpisodes != null
                ? (s.episodes > 0 ? Math.min(s.episodes, s.releasedEpisodes + 2) : s.releasedEpisodes + 2)
                : (s.episodes > 0 ? s.episodes : 10000);
            const adjustSeason = (e: React.MouseEvent, delta: number) => {
              e.stopPropagation();
              if (!onSaveSeasonProgress || (delta > 0 && isUnreleased)) return;
              const nextParts = anime.seasonProgress!.map((part, idx) => {
                if (idx !== i) return part;
                const partCap =
                  part.status === 'RELEASING' && part.releasedEpisodes != null
                    ? (part.episodes > 0 ? Math.min(part.episodes, part.releasedEpisodes + 2) : part.releasedEpisodes + 2)
                    : (part.episodes > 0 ? part.episodes : 10000);
                const nextWatched = Math.max(0, Math.min(partCap, (part.watchedEpisodes || 0) + delta));
                return { ...part, watchedEpisodes: nextWatched };
              });
              onSaveSeasonProgress(anime.id, nextParts);
            };
            return (
              <li
                key={s.key || `${s.anilistId ?? 's'}-${i}`}
                className={`flex items-center gap-2 rounded-md px-2 py-1 ${isExcluded ? 'bg-slate-900/40 text-slate-500' : 'bg-slate-900/60'}`}
              >
                <span className="truncate flex-1" title={s.title || `Season ${i + 1}`} dir="auto">
                  {s.title || `Season ${i + 1}`}
                  {s.format && s.format !== 'TV' && (
                    <span className="ms-1 rounded bg-slate-800 px-1 py-0.2 text-[9px] text-slate-400">
                      {s.format}
                    </span>
                  )}
                  {isExcluded && (
                    <span className="ms-1 text-[9px] text-slate-500">{t('card.excluded')}</span>
                  )}
                  {isUnreleased && (
                    <span className="ms-1 text-[9px] text-amber-400/90">{t('card.notAired')}</span>
                  )}
                </span>
                <span className={`font-mono text-[10px] tabular-nums ${seasonDone ? 'text-emerald-400' : 'text-slate-300'}`} dir="ltr">
                  {w}/{t || '?'}
                </span>
                <span className="hidden sm:block w-12 h-1 bg-slate-950 rounded-full overflow-hidden shrink-0">
                  <span
                    className={`block h-full transition-all duration-300 ${seasonDone ? 'bg-emerald-500' : isExcluded ? 'bg-slate-600' : 'bg-purple-500'}`}
                    style={{ width: `${pct}%` }}
                  />
                </span>
                {onSaveSeasonProgress && (
                  <span className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => adjustSeason(e, -1)}
                      disabled={w <= 0}
                      title={t('card.decEp')}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1 min-h-[34px] sm:min-h-[24px] text-[11px] text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={(e) => adjustSeason(e, 1)}
                      disabled={isUnreleased || (maxAllowed > 0 && w >= maxAllowed)}
                      title={isUnreleased ? t('card.notAired') : t('card.incEp')}
                      className="rounded bg-purple-700/80 px-2 py-1 min-h-[34px] sm:min-h-[24px] text-[11px] font-bold text-white hover:bg-purple-600 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      +1
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Dedicated Bottom Quick-Action Strip */}
      <div className="mt-3 pt-2.5 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span
            className="text-[10px] sm:text-xs rounded-md px-2 py-1 font-mono whitespace-nowrap"
            style={{
              backgroundColor: `${statusMeta.color}20`,
              color: statusMeta.color,
              border: `1px solid ${statusMeta.color}40`,
            }}
          >
            {statusLabel(anime.status)}
          </span>
          {(anime.seasonProgress?.length ?? 0) > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowSeasons(prev => !prev);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900/70 px-2.5 min-h-[36px] sm:min-h-[30px] text-[10px] font-medium text-slate-300 hover:border-purple-500/40 hover:text-purple-200 transition-colors cursor-pointer"
            >
              <Layers className="h-3 w-3 text-purple-400" />
              <span>{t('card.seasons')} ({anime.seasonProgress!.length})</span>
              {showSeasons ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onTogglePin && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                onTogglePin(anime.id);
              }}
              title={isPinned ? t('card.unpin') : t('card.pinTop')}
              aria-label={isPinned ? t('card.unpin') : t('card.pin')}
              className={`touch-btn inline-flex items-center justify-center rounded-lg border px-2 py-1.5 transition cursor-pointer ${
                isPinned
                  ? 'border-amber-500/50 bg-amber-950/50 text-amber-300'
                  : 'border-slate-800 bg-slate-950/50 text-slate-500 hover:border-amber-500/30 hover:text-amber-200'
              }`}
            >
              <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-amber-400' : ''}`} />
            </button>
          )}
          {watched > 0 && (
            <button
              type="button"
              onClick={handleDecrementEpisode}
              title={t('card.decEp')}
              aria-label={t('card.decEp')}
              className="touch-btn inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-xs font-mono text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          )}
          {anime.status !== 'done' && (total <= 0 || watched < total) && (
            <button
              type="button"
              onClick={handleIncrementEpisode}
              title={t('card.incEp')}
              aria-label={t('card.incEp')}
              className="touch-btn inline-flex items-center justify-center gap-1 bg-purple-950/70 hover:bg-purple-600 text-purple-200 hover:text-white border border-purple-500/40 px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all active:scale-95 cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>+1</span>
            </button>
          )}
        </div>
      </div>

      {/* PRE-WATCH METADATA TOGGLE & BREAKDOWN */}
      {isUnwatched && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-3 pt-2.5 border-t border-purple-900/20"
        >
          <div className="flex items-center justify-between">
            <button
              onClick={() => setShowPreWatchDetails(!showPreWatchDetails)}
              className="text-[11px] text-purple-300 hover:text-purple-200 flex items-center gap-1.5 font-medium transition-colors cursor-pointer bg-purple-950/40 hover:bg-purple-900/40 px-2.5 py-1 rounded-md border border-purple-800/30"
            >
              <Compass className="w-3.5 h-3.5 text-purple-400" />
              <span>{showPreWatchDetails ? 'إخفاء بطاقة التشريح قبل المشاهدة' : '🔍 فحص وتشريح العمل قبل البدء (Pre-Watch Metadata)'}</span>
            </button>
          </div>

          {showPreWatchDetails && (
            <div className="mt-2.5 p-3 rounded-lg bg-slate-950/80 border border-purple-900/30 text-xs space-y-2 animate-fadeIn">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex items-start gap-2 bg-slate-900/50 p-2 rounded border border-slate-800/80">
                  <Compass className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[10px] text-slate-400 font-semibold">الديموغرافيا والتصنيف الأساسي:</div>
                    <div className="text-slate-200 font-medium">{meta.demographic}</div>
                  </div>
                </div>

                <div className="flex items-start gap-2 bg-slate-900/50 p-2 rounded border border-slate-800/80">
                  <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[10px] text-slate-400 font-semibold">طابع وأجواء العمل (Tone & Vibe):</div>
                    <div className="text-slate-200 font-medium">{meta.toneAndVibe}</div>
                  </div>
                </div>

                <div className="flex items-start gap-2 bg-slate-900/50 p-2 rounded border border-slate-800/80">
                  <Layers className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[10px] text-slate-400 font-semibold">التصنيف الفرعي والمواضيع:</div>
                    <div className="text-slate-200 flex flex-wrap gap-1 mt-0.5">
                      {meta.subGenres.map((sg, idx) => (
                        <span key={idx} className="bg-slate-800 text-[10px] text-emerald-300 px-1.5 py-0.5 rounded border border-slate-700">
                          {sg}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2 bg-slate-900/50 p-2 rounded border border-slate-800/80">
                  <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[10px] text-slate-400 font-semibold">طبيعة الرتم ونوع المحتوى:</div>
                    <div className="text-slate-200 font-medium">{meta.pacingAdvisory}</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Expanded Details Drawer */}
      {expanded && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-3.5 pt-3.5 border-t border-purple-900/20 space-y-3 animate-fadeIn"
        >
          {/* Change Status & Episode Controller */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-400">{t('card.statusChange')}:</span>
              <select
                value={anime.status}
                onChange={(e) => onUpdateStatus(anime.id, e.target.value as AnimeStatus)}
                className="bg-slate-900 border border-slate-800 text-slate-200 text-base sm:text-xs rounded-md px-2 py-1 focus:outline-none focus:border-purple-500 cursor-pointer"
              >
                {Object.keys(STATUSES).map((stKey) => (
                  <option key={stKey} value={stKey} className="bg-slate-900">
                    {statusLabel(stKey as AnimeStatus)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-400">{t('card.episode')}:</span>
              <input
                type="number"
                min={0}
                max={total > 0 ? total : undefined}
                value={watchedDraft}
                onChange={(e) => setWatchedDraft(e.target.value)}
                onBlur={commitWatchedDraft}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitWatchedDraft();
                    (e.currentTarget as HTMLInputElement).blur();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setWatchedDraft(String(watched));
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }}
                className="w-16 bg-slate-900 border border-slate-800 text-slate-100 text-base sm:text-xs font-mono rounded-md px-2 py-1 text-center focus:outline-none focus:border-purple-500"
              />
              <span className="text-xs text-slate-500 font-mono" dir="ltr">/ {total > 0 ? fmtNum(total) : t('card.unknown')}</span>
            </div>
          </div>

          {anime.episodeStopped && (
            <div className="text-xs text-rose-300/90 italic bg-rose-950/20 border border-rose-900/30 p-2 rounded-lg" dir="auto">
              📌 {anime.episodeStopped}
            </div>
          )}

          {onCheckSeason && (
            <div className="bg-slate-950/60 border border-slate-800 p-2.5 rounded-lg space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-sky-400 font-medium">{t('card.seasons')}:</div>
                <button
                  onClick={() => onCheckSeason(anime.id)}
                  disabled={isCheckingSeason}
                  className="flex items-center gap-1 text-[11px] text-sky-300 hover:text-white bg-sky-950/50 hover:bg-sky-700 border border-sky-800/50 px-2 py-0.5 rounded transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isCheckingSeason ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                  {t('card.checkSeason')}
                </button>
              </div>
              {anime.seasonInfo ? (
                <>
                  <div className="text-xs text-slate-200" dir="auto">{describeSeasonInfo(anime.seasonInfo)}</div>
                  {anime.seasonInfo.matchedTitle && (
                    <div className="text-[10px] text-slate-500" dir="auto">
                      {anime.seasonInfo.siteUrl ? (
                        <a href={anime.seasonInfo.siteUrl} target="_blank" rel="noreferrer" className="underline hover:text-sky-400">
                          {anime.seasonInfo.matchedTitle}
                        </a>
                      ) : (
                        anime.seasonInfo.matchedTitle
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-[11px] text-slate-500">—</div>
              )}
            </div>
          )}

          {anime.nextRelease && !anime.seasonInfo && (
            <div className="bg-sky-950/20 border border-sky-800/40 p-2.5 rounded-lg">
              <div className="text-xs text-sky-200 mt-1" dir="auto">
                [{anime.nextRelease.type}] {anime.nextRelease.title}
              </div>
              <div className="text-[11px] text-amber-300 font-mono mt-1" dir="ltr">
                📅 {anime.nextRelease.date}
              </div>
            </div>
          )}

          {anime.synopsis && (
            shouldHideSynopsis ? (
              <button
                type="button"
                onClick={() => setSpoilerRevealed(true)}
                className="w-full text-start text-xs text-amber-200/90 bg-amber-950/25 border border-amber-500/30 p-2.5 rounded-lg hover:bg-amber-950/40 cursor-pointer"
              >
                👁 {t('card.spoilerHidden')}
              </button>
            ) : (
              <div className="space-y-1">
                <div dir="auto" className="text-xs text-slate-300 leading-relaxed bg-slate-900/30 p-2.5 rounded-lg italic">
                  &quot;{anime.synopsis}&quot;
                </div>
                {hideSpoilers && isUnwatched && spoilerRevealed && (
                  <button
                    type="button"
                    onClick={() => setSpoilerRevealed(false)}
                    className="text-[10px] text-amber-300/80 hover:underline cursor-pointer"
                  >
                    {t('card.spoilerHideAgain')}
                  </button>
                )}
              </div>
            )
          )}

          <div className="rounded-lg border border-slate-800 bg-slate-950/55 p-2.5 space-y-2">
            <div className="text-[11px] font-semibold text-slate-300">{t('card.watch')}</div>
            <div className="flex flex-wrap gap-1.5">
              <a href={`https://www.justwatch.com/ae/search?q=${watchQuery}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-md border border-amber-500/20 bg-amber-950/20 px-2 py-1 text-[10px] text-amber-200 hover:bg-amber-900/40">JustWatch UAE <ExternalLink className="h-3 w-3" /></a>
              <a href={`https://www.crunchyroll.com/search?q=${watchQuery}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-md border border-orange-500/20 bg-orange-950/20 px-2 py-1 text-[10px] text-orange-200 hover:bg-orange-900/40">Crunchyroll <ExternalLink className="h-3 w-3" /></a>
              <a href={`https://www.netflix.com/search?q=${watchQuery}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-md border border-rose-500/20 bg-rose-950/20 px-2 py-1 text-[10px] text-rose-200 hover:bg-rose-900/40">Netflix <ExternalLink className="h-3 w-3" /></a>
              <a href={`https://www.google.com/search?q=${watchQuery} anime official streaming UAE`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800">{t('controls.globalSearch')} <ExternalLink className="h-3 w-3" /></a>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
              <Star className="w-3.5 h-3.5 text-amber-400" />
              <span>{t('card.personal')}:</span>
              {editingRating ? (
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={ratingDraft}
                    placeholder="0 - 10"
                    onChange={(e) => setRatingDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveRating();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setEditingRating(false);
                      }
                    }}
                    autoFocus
                    className="w-16 bg-slate-900 border border-amber-500 text-amber-400 text-base sm:text-xs font-mono rounded px-1.5 py-0.5 text-center focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSaveRating}
                    title={t('card.save')}
                    className="inline-flex items-center gap-0.5 rounded bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1.5 min-h-[34px] sm:min-h-0 text-[10px] font-bold text-white cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>{t('card.save')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingRating(false)}
                    title={t('card.cancel')}
                    className="inline-flex items-center justify-center rounded bg-slate-800 hover:bg-slate-700 p-1.5 min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 text-slate-300 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                  {anime.rating != null && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateRating(anime.id, null);
                        setEditingRating(false);
                      }}
                      title={t('card.delete')}
                      className="rounded border border-rose-500/30 bg-rose-950/40 px-2.5 py-1.5 min-h-[34px] sm:min-h-0 text-[10px] text-rose-300 hover:bg-rose-900/50 cursor-pointer"
                    >
                      {t('card.delete')}
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setRatingDraft(anime.rating != null ? String(anime.rating) : '');
                      setEditingRating(true);
                    }}
                    className="text-amber-400 font-mono font-bold hover:underline cursor-pointer flex items-center gap-1 min-h-[34px] sm:min-h-0"
                    dir="ltr"
                  >
                    {anime.rating != null ? `★ ${anime.rating}/10` : t('card.rate')}
                    <Edit3 className="w-3 h-3 text-slate-500" />
                  </button>
                </div>
              )}
            </div>

            {confirmBeforeDelete && isConfirmingDelete ? (
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex items-center gap-1.5 bg-rose-950/60 border border-rose-800/60 px-2 py-1 rounded text-xs animate-fadeIn"
              >
                <span className="text-rose-200 text-[11px]">{t('card.confirmDelete')}?</span>
                <button
                  onClick={() => {
                    onDeleteAnime(anime.id);
                    setIsConfirmingDelete(false);
                  }}
                  className="bg-rose-600 hover:bg-rose-500 text-white px-2.5 py-1.5 min-h-[34px] sm:min-h-0 rounded text-[10px] font-bold transition-all cursor-pointer"
                >
                  {t('card.delete')}
                </button>
                <button
                  onClick={() => setIsConfirmingDelete(false)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-2.5 py-1.5 min-h-[34px] sm:min-h-0 rounded text-[10px] transition-all cursor-pointer"
                >
                  {t('card.cancel')}
                </button>
              </div>
            ) : (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirmBeforeDelete) {
                    setIsConfirmingDelete(true);
                  } else {
                    onDeleteAnime(anime.id);
                  }
                }}
                className="text-slate-500 hover:text-rose-400 text-xs flex items-center gap-1 transition-all cursor-pointer px-2 py-1.5 min-h-[34px] sm:min-h-0 rounded hover:bg-rose-950/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('card.delete')}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const AnimeCard = React.memo(AnimeCardComponent);
