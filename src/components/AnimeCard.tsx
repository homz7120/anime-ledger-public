import React, { useEffect, useMemo, useState } from 'react';
import { AnimeItem, AnimeSeasonProgress, AnimeStatus } from '../types';
import { STATUSES } from '../data/constants';
import { getAnimeMetadata } from '../data/preWatchMetadata';
import { describeSeasonInfo, isNewsworthy, KIND_LABELS } from '../lib/seasons';
import { 
  ChevronDown, 
  ChevronUp, 
  Star, 
  PlusCircle, 
  Edit3, 
  Trash2, 
  Sparkles, 
  Compass, 
  Layers, 
  Flame, 
  Clock, 
  Globe,
  RefreshCw,
  Loader2,
  Radio,
  ExternalLink,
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
}

const SEASON_BADGE_COLORS: Record<string, string> = {
  airing: '#34d399',
  upcoming: '#38bdf8',
  announced: '#a78bfa',
  hiatus: '#f87171',
};

export const AnimeCard: React.FC<AnimeCardProps> = ({
  anime,
  onUpdateEpisode,
  onUpdateStatus,
  onUpdateRating,
  onDeleteAnime,
  onCheckSeason,
  onSaveSeasonProgress,
  isCheckingSeason = false,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [showSeasons, setShowSeasons] = useState(false);
  const [editingRating, setEditingRating] = useState(false);
  const [showPreWatchDetails, setShowPreWatchDetails] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [episodeDraft, setEpisodeDraft] = useState(String(anime.watchedEps || 0));

  const statusMeta = STATUSES[anime.status] || STATUSES.watchlater;
  const isSecret = anime.category === 'secret';
  const isUnwatched = anime.status === 'watchlater' || anime.status === 'upcoming';

  const watched = Math.max(0, anime.watchedEps || 0);
  const total = Math.max(0, Number(anime.episodes) || 0);
  const meta = useMemo(() => getAnimeMetadata(anime), [anime]);

  useEffect(() => setEpisodeDraft(String(watched)), [anime.id, watched]);

  const commitEpisodeDraft = () => {
    const parsed = Number.parseInt(episodeDraft, 10);
    if (!Number.isFinite(parsed)) {
      setEpisodeDraft(String(watched));
      return;
    }
    const next = total > 0 ? Math.min(total, Math.max(0, parsed)) : Math.max(0, parsed);
    setEpisodeDraft(String(next));
    onUpdateEpisode(anime.id, next);
  };
  const progressPercent = total > 0 ? Math.min(100, Math.round((watched / total) * 100)) : 0;

  // Compute strictly separate Global & Personal / Predicted ratings
  const globalScore = anime.globalRating ?? meta.globalRating;
  const personalScore = (anime.rating !== null && anime.rating !== undefined) ? `${anime.rating}/10` : null;
  const predictedMatch = `${meta.predictedMatch}% توافق`;
  const watchQuery = encodeURIComponent(anime.nameEn || anime.name);

  const handleIncrementEpisode = (e: React.MouseEvent) => {
    e.stopPropagation();
    const newCount = watched + 1;
    onUpdateEpisode(anime.id, newCount);
  };

  return (
    <div
      onClick={() => setExpanded(!expanded)}
      className="bg-purple-900/5 hover:bg-purple-900/15 border border-purple-900/20 hover:border-purple-500/40 rounded-xl p-3.5 sm:p-4 transition-all duration-200 cursor-pointer shadow-sm group relative"
    >
      <div className="flex items-start sm:items-center gap-3">
        {/* Status Dot Indicator */}
        <span
          className="text-sm select-none mt-1 sm:mt-0"
          style={{ color: statusMeta.color }}
          title={statusMeta.label}
        >
          {statusMeta.dot}
        </span>

        {/* Thumbnail Image */}
        {anime.imageUrl && (
          <img
            src={anime.imageUrl}
            alt={anime.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-12 h-16 object-cover rounded-lg border border-slate-700/70 shadow-sm shrink-0 bg-slate-900"
          />
        )}

        {/* Core Metadata & Dual Ratings */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
              {isSecret ? (
                <span className="blur-xs hover:blur-none transition-all text-slate-500">
                  {anime.name}
                </span>
              ) : (
                anime.name
              )}
            </h3>

            {/* ISOLATED RATING BADGES (Strict Rule #2) */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* 1. Global Rating Badge */}
              <span 
                className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-mono font-semibold text-amber-300 bg-amber-950/40 border border-amber-500/30 px-1.5 py-0.5 rounded shadow-xs"
                title="التقييم العالمي الموثق (MAL / IMDb / AniList)"
              >
                <Globe className="w-2.5 h-2.5 text-amber-400" />
                <span>★ {globalScore.toFixed(1)}/10</span>
                <span className="text-[9px] text-amber-400/70 font-sans hidden sm:inline">(عالمي)</span>
              </span>

              {anime.metadataSource && (
                <span
                  className="inline-flex items-center gap-1 text-[9px] font-medium text-cyan-200 bg-cyan-950/40 border border-cyan-700/30 px-1.5 py-0.5 rounded"
                  title="مصدر بيانات هذا العمل؛ راجعه عند وجود اختلافات"
                >
                  بيانات: {anime.metadataSource}
                </span>
              )}

              {/* 2. Personal / Predicted Rating Badge */}
              {personalScore ? (
                <span 
                  className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-mono font-semibold text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 px-1.5 py-0.5 rounded shadow-xs"
                  title="تقييمك الشخصي المسجل"
                >
                  <Star className="w-2.5 h-2.5 fill-emerald-400 text-emerald-400" />
                  <span>{personalScore}</span>
                  <span className="text-[9px] text-emerald-400/70 font-sans hidden sm:inline">(شخصي)</span>
                </span>
              ) : (
                <span 
                  className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-mono font-semibold text-purple-300 bg-purple-950/50 border border-purple-500/30 px-1.5 py-0.5 rounded shadow-xs"
                  title="نسبة التوافق المتوقعة بناءً على ذوقك بالسجل"
                >
                  <Sparkles className="w-2.5 h-2.5 text-purple-400" />
                  <span>🎯 {predictedMatch}</span>
                </span>
              )}
            </div>
          </div>

          <div className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
            {anime.nameEn} • ({watched.toLocaleString('ar-EG')} / {total > 0 ? total.toLocaleString('ar-EG') : 'غير معروف'} حلقة)
          </div>

          {/* شارة الموسم الجديد (من الفحص الآلي) */}
          {isNewsworthy(anime.seasonInfo) && (
            <div
              className="inline-flex items-center gap-1 text-[10px] mt-1 px-1.5 py-0.5 rounded border max-w-full"
              style={{
                color: SEASON_BADGE_COLORS[anime.seasonInfo!.kind],
                borderColor: `${SEASON_BADGE_COLORS[anime.seasonInfo!.kind]}55`,
                background: `${SEASON_BADGE_COLORS[anime.seasonInfo!.kind]}14`,
              }}
              title={describeSeasonInfo(anime.seasonInfo!)}
            >
              <Radio className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">
                {KIND_LABELS[anime.seasonInfo!.kind]}
                {!anime.seasonInfo!.isSelf && anime.seasonInfo!.title ? ` — ${anime.seasonInfo!.title}` : ''}
              </span>
            </div>
          )}

          {/* Mini progress bar */}
          <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden mt-2">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${progressPercent}%`,
                backgroundColor: statusMeta.color,
              }}
            />
          </div>
          {(anime.seasonProgress?.length ?? 0) > 1 && (
            <div className="mt-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowSeasons(prev => !prev);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900/70 px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:border-purple-500/40 hover:text-purple-200 transition-colors cursor-pointer"
              >
                <Layers className="h-3 w-3 text-purple-400" />
                <span>المواسم ({anime.seasonProgress!.length})</span>
                {showSeasons ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
              {showSeasons && (
                <ul className="mt-2 space-y-1.5 border-t border-slate-800/70 pt-2 text-[11px] text-slate-300">
                  {anime.seasonProgress!.map((s, i) => {
                    const t = s.episodes || s.releasedEpisodes || 0;
                    const w = s.watchedEpisodes || 0;
                    const pct = t > 0 ? Math.min(100, Math.round((w / t) * 100)) : 0;
                    const isExcluded = s.includeInSeriesTotal === false;
                    const seasonDone = t > 0 && w >= t;
                    const adjustSeason = (e: React.MouseEvent, delta: number) => {
                      e.stopPropagation();
                      if (!onSaveSeasonProgress) return;
                      const nextParts = anime.seasonProgress!.map((part, idx) => {
                        if (idx !== i) return part;
                        const maxEp = part.episodes > 0 ? part.episodes : 10000;
                        const nextWatched = Math.max(0, Math.min(maxEp, (part.watchedEpisodes || 0) + delta));
                        return { ...part, watchedEpisodes: nextWatched };
                      });
                      onSaveSeasonProgress(anime.id, nextParts);
                    };
                    return (
                      <li
                        key={s.key || `${s.anilistId ?? 's'}-${i}`}
                        className={`flex items-center gap-2 rounded-md px-1.5 py-0.5 ${isExcluded ? 'bg-slate-900/40 text-slate-500' : 'bg-slate-900/60'}`}
                      >
                        <span className="truncate flex-1" title={s.title || `الموسم ${i + 1}`}>
                          {s.title || `الموسم ${i + 1}`}
                          {s.format && s.format !== 'TV' && (
                            <span className="mr-1 rounded bg-slate-800 px-1 py-0.2 text-[9px] text-slate-400">
                              {s.format}
                            </span>
                          )}
                          {isExcluded && (
                            <span className="mr-1 text-[9px] text-slate-500">(مستثنى)</span>
                          )}
                        </span>
                        <span className={`font-mono text-[10px] ${seasonDone ? 'text-emerald-400' : 'text-slate-300'}`}>
                          {w}/{t || '؟'}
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
                              title="إنقاص حلقة من هذا الموسم"
                              className="rounded border border-slate-700 bg-slate-950 px-1 py-0 text-[10px] text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              -
                            </button>
                            <button
                              type="button"
                              onClick={(e) => adjustSeason(e, 1)}
                              disabled={t > 0 && w >= t}
                              title="إضافة حلقة لهذا الموسم (+1)"
                              className="rounded bg-purple-700/70 px-1.5 py-0 text-[10px] font-bold text-white hover:bg-purple-600 disabled:opacity-30 cursor-pointer"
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
            </div>
          )}
        </div>

        {/* Actions & Status Badge */}
        <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
          {/* Quick episode increment (+1) button */}
          {anime.status !== 'done' && (total <= 0 || watched < total) && (
            <button
              onClick={handleIncrementEpisode}
              title="إضافة حلقة مشاهدة (+1)"
              className="flex items-center gap-1 bg-purple-950/60 hover:bg-purple-600 text-purple-300 hover:text-white border border-purple-500/30 px-2 py-1 rounded-lg text-xs font-mono transition-all active:scale-95 cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">+1</span>
            </button>
          )}

          {/* Status Badge */}
          <span
            className="text-[10px] sm:text-xs rounded-md px-2 py-1 font-mono whitespace-nowrap"
            style={{
              backgroundColor: `${statusMeta.color}20`,
              color: statusMeta.color,
              border: `1px solid ${statusMeta.color}40`,
            }}
          >
            {statusMeta.label}
          </span>

          <span className="text-slate-500 text-xs">
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </div>
      </div>

      {/* PRE-WATCH METADATA TOGGLE & BREAKDOWN (Strict Rule #3) */}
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
            <span className="text-[10px] text-slate-500 font-mono">
              توقع التوافق: <strong className="text-purple-400">{predictedMatch}</strong>
            </span>
          </div>

          {showPreWatchDetails && (
            <div className="mt-2.5 p-3 rounded-lg bg-slate-950/80 border border-purple-900/30 text-xs space-y-2 animate-fadeIn">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {/* 1. Demographic & Main Genre */}
                <div className="flex items-start gap-2 bg-slate-900/50 p-2 rounded border border-slate-800/80">
                  <Compass className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[10px] text-slate-400 font-semibold">الديموغرافيا والتصنيف الأساسي:</div>
                    <div className="text-slate-200 font-medium">{meta.demographic}</div>
                  </div>
                </div>

                {/* 2. Tone & Vibe */}
                <div className="flex items-start gap-2 bg-slate-900/50 p-2 rounded border border-slate-800/80">
                  <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[10px] text-slate-400 font-semibold">طابع وأجواء العمل (Tone & Vibe):</div>
                    <div className="text-slate-200 font-medium">{meta.toneAndVibe}</div>
                  </div>
                </div>

                {/* 3. Sub-genres & Themes */}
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

                {/* 4. Pacing Advisory */}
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
              <span className="text-[11px] text-slate-400">تغيير الحالة:</span>
              <select
                value={anime.status}
                onChange={(e) => onUpdateStatus(anime.id, e.target.value as AnimeStatus)}
                className="bg-slate-900 border border-slate-800 text-slate-200 text-xs rounded-md px-2 py-1 focus:outline-none focus:border-purple-500 cursor-pointer"
              >
                {Object.entries(STATUSES).map(([stKey, stMeta]) => (
                  <option key={stKey} value={stKey} className="bg-slate-900">
                    {stMeta.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-400">الحلقات المشاهدة:</span>
              <input
                type="number"
                min={0}
                max={total > 0 ? total : undefined}
                value={episodeDraft}
                onChange={e => setEpisodeDraft(e.target.value)}
                onBlur={commitEpisodeDraft}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                onClick={e => e.stopPropagation()}
                className="w-16 bg-slate-900 border border-slate-800 text-slate-100 text-base sm:text-xs font-mono rounded-md px-2 py-1 text-center focus:outline-none focus:border-purple-500"
              />
              <span className="text-xs text-slate-500 font-mono">/ {total > 0 ? total.toLocaleString('ar-EG') : 'عدد غير معروف'}</span>
            </div>
          </div>

          {/* Stopped info if any */}
          {anime.episodeStopped && (
            <div className="text-xs text-rose-300/90 italic bg-rose-950/20 border border-rose-900/30 p-2 rounded-lg">
              📌 {anime.episodeStopped}
            </div>
          )}

          {/* فحص المواسم لهذا العمل */}
          {onCheckSeason && (
            <div className="bg-slate-950/60 border border-slate-800 p-2.5 rounded-lg space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-sky-400 font-medium">حالة المواسم:</div>
                <button
                  onClick={() => onCheckSeason(anime.id)}
                  disabled={isCheckingSeason}
                  className="flex items-center gap-1 text-[11px] text-sky-300 hover:text-white bg-sky-950/50 hover:bg-sky-700 border border-sky-800/50 px-2 py-0.5 rounded transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isCheckingSeason ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                  فحص هذا العمل
                </button>
              </div>
              {anime.seasonInfo ? (
                <>
                  <div className="text-xs text-slate-200">{describeSeasonInfo(anime.seasonInfo)}</div>
                  {anime.seasonInfo.matchedTitle && (
                    <div className="text-[10px] text-slate-500">
                      مطابق مع:{' '}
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
                <div className="text-[11px] text-slate-500">لم يُفحص بعد</div>
              )}
            </div>
          )}

          {/* Next Release Information (إدخال يدوي قديم) */}
          {anime.nextRelease && !anime.seasonInfo && (
            <div className="bg-sky-950/20 border border-sky-800/40 p-2.5 rounded-lg">
              <div className="text-xs text-sky-400 font-medium">مستجدات الإصدار:</div>
              <div className="text-xs text-slate-200 mt-1">
                [{anime.nextRelease.type}] {anime.nextRelease.title}
              </div>
              <div className="text-[11px] text-amber-300 font-mono mt-1">
                📅 {anime.nextRelease.date}
              </div>
            </div>
          )}

          {/* Synopsis */}
          {anime.synopsis && (
            <div className="text-xs text-slate-300 leading-relaxed bg-slate-900/30 p-2.5 rounded-lg italic">
              "{anime.synopsis}"
            </div>
          )}

          {/* Where to watch: availability depends on country and licensing; these are search destinations, not guarantees. */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/55 p-2.5 space-y-2">
            <div className="text-[11px] font-semibold text-slate-300">أين يمكن مشاهدته؟ <span className="font-normal text-slate-500">— ابحث في الخدمات</span></div>
            <div className="flex flex-wrap gap-1.5">
              <a href={`https://www.justwatch.com/ae/search?q=${watchQuery}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-md border border-amber-500/20 bg-amber-950/20 px-2 py-1 text-[10px] text-amber-200 hover:bg-amber-900/40">JustWatch الإمارات <ExternalLink className="h-3 w-3" /></a>
              <a href={`https://www.crunchyroll.com/search?q=${watchQuery}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-md border border-orange-500/20 bg-orange-950/20 px-2 py-1 text-[10px] text-orange-200 hover:bg-orange-900/40">Crunchyroll <ExternalLink className="h-3 w-3" /></a>
              <a href={`https://www.netflix.com/search?q=${watchQuery}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-md border border-rose-500/20 bg-rose-950/20 px-2 py-1 text-[10px] text-rose-200 hover:bg-rose-900/40">Netflix <ExternalLink className="h-3 w-3" /></a>
              <a href={`https://www.google.com/search?q=${watchQuery} anime official streaming UAE`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800">بحث موسّع <ExternalLink className="h-3 w-3" /></a>
            </div>
            <p className="text-[10px] text-slate-600">التوفر حسب الدولة وحقوق العرض؛ لا تعني هذه الروابط أن العمل متاح على الخدمة المحددة.</p>
          </div>

          {/* Rating Edit & Delete Row */}
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Star className="w-3.5 h-3.5 text-amber-400" />
              <span>التقييم الشخصي:</span>
              {editingRating ? (
                <input
                  type="number"
                  step="0.1"
                  min="1"
                  max="10"
                  defaultValue={anime.rating || 8}
                  onBlur={(e) => {
                    const val = parseFloat(e.target.value);
                    onUpdateRating(anime.id, isNaN(val) ? null : val);
                    setEditingRating(false);
                  }}
                  autoFocus
                  className="w-14 bg-slate-900 border border-amber-500 text-amber-400 text-base sm:text-xs font-mono rounded px-1.5 py-0.5 text-center"
                />
              ) : (
                <button
                  onClick={() => setEditingRating(true)}
                  className="text-amber-400 font-mono font-bold hover:underline cursor-pointer flex items-center gap-1"
                >
                  {anime.rating ? `★ ${anime.rating}/10` : 'إضافة تقييم شخصي'}
                  <Edit3 className="w-3 h-3 text-slate-500" />
                </button>
              )}
            </div>

            {isConfirmingDelete ? (
              <div 
                onClick={(e) => e.stopPropagation()} 
                className="flex items-center gap-1.5 bg-rose-950/60 border border-rose-800/60 px-2 py-1 rounded text-xs animate-fadeIn"
              >
                <span className="text-rose-200 text-[11px]">تأكيد الحذف؟</span>
                <button
                  onClick={() => {
                    onDeleteAnime(anime.id);
                    setIsConfirmingDelete(false);
                  }}
                  className="bg-rose-600 hover:bg-rose-500 text-white px-2 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer"
                >
                  نعم، احذف
                </button>
                <button
                  onClick={() => setIsConfirmingDelete(false)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-1.5 py-0.5 rounded text-[10px] transition-all cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            ) : (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsConfirmingDelete(true);
                }}
                className="text-slate-500 hover:text-rose-400 text-xs flex items-center gap-1 transition-all cursor-pointer px-1.5 py-1 rounded hover:bg-rose-950/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
