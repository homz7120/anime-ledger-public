import React, { useMemo, useState } from 'react';
import { Dices, Play, Plus, Sparkles, X } from 'lucide-react';
import { AnimeItem } from '../types';
import { getCategoryMeta, STATUSES } from '../data/constants';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { useI18n } from '../lib/i18n';

type PickerMode = 'all' | 'watching' | 'short' | 'watchlater';

interface QuickWatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  animeList: AnimeItem[];
  onUpdateEpisode: (id: number, eps: number) => void;
}



export const QuickWatchModal: React.FC<QuickWatchModalProps> = ({
  isOpen,
  onClose,
  animeList,
  onUpdateEpisode,
}) => {
  const { t, statusLabel, categoryLabel, fmtNum } = useI18n();
  const MODE_LABELS: Record<PickerMode, string> = { all: t('quickWatch.filterAll'), watching: t('quickWatch.filterWatching'), short: t('quickWatch.filterShort'), watchlater: t('quickWatch.filterLater') };
  const [mode, setMode] = useState<PickerMode>('all');
  const [pickIndex, setPickIndex] = useState(0);

  useModalBehavior(isOpen, onClose);

  const candidates = useMemo(() => {
    const base = animeList.filter(a => a.category !== 'secret' && a.status !== 'done' && a.status !== 'upcoming');
    if (mode === 'watching') return base.filter(a => a.status === 'watching' || a.status === 'partial');
    if (mode === 'short') return base.filter(a => a.episodes > 0 && a.episodes <= 13);
    if (mode === 'watchlater') return base.filter(a => a.status === 'watchlater' || a.category === 'watchlater');
    return base;
  }, [animeList, mode]);

  if (!isOpen) return null;

  const picked = candidates.length > 0 ? candidates[pickIndex % candidates.length] : null;
  const catMeta = picked ? getCategoryMeta(picked.category) : null;
  const statusMeta = picked ? STATUSES[picked.status] : null;
  const mins = picked?.episodeMinutes || 23;

  const shuffle = () => {
    if (candidates.length <= 1) return;
    const next = Math.floor(Math.random() * candidates.length);
    setPickIndex(next === pickIndex % candidates.length ? (next + 1) % candidates.length : next);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/85 p-0 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('quickWatch.aria')}
    >
      <div
        className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain space-y-4 rounded-t-2xl sm:rounded-2xl border border-purple-500/30 bg-slate-900 p-5 shadow-2xl safe-pb animate-sheetUp sm:animate-fadeIn"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-purple-300">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <span>{t('quickWatch.aria')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="touch-btn inline-flex items-center justify-center rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
            aria-label={t('common.close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5 sm:pb-0">
          {(Object.keys(MODE_LABELS) as PickerMode[]).map(key => (
            <button
              key={key}
              type="button"
              onClick={() => { setMode(key); setPickIndex(0); }}
              className={`touch-chip shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                mode === key
                  ? 'bg-purple-600 text-white'
                  : 'border border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              {MODE_LABELS[key]}
            </button>
          ))}
        </div>

        {!picked ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
            {t('quickWatch.empty')}
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-slate-100">{picked.name}</h3>
                {picked.nameEn && picked.nameEn !== picked.name && (
                  <p className="truncate text-[11px] text-slate-400">{picked.nameEn}</p>
                )}
              </div>
              {statusMeta && (
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold border"
                  style={{
                    color: statusMeta.color,
                    backgroundColor: `${statusMeta.color}20`,
                    borderColor: `${statusMeta.color}40`,
                  }}
                >
                  {statusLabel(picked.status)}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              {catMeta && (
                <span className="rounded bg-slate-900 px-2 py-0.5 text-slate-200">
                  {catMeta.icon} {categoryLabel(picked.category)}
                </span>
              )}
              <span className="tabular-nums">{t('quickWatch.episodes')} <b className="text-[var(--app-text)]" dir="ltr">{fmtNum(picked.watchedEps)}/{picked.episodes > 0 ? fmtNum(picked.episodes) : '?'}</b></span>
              <span>{t('quickWatch.minsPerEp', { mins: fmtNum(mins) })}</span>
              {picked.globalRating && <span className="tabular-nums">★ {picked.globalRating}</span>}
            </div>

            {picked.synopsis && (
              <p className="line-clamp-3 text-[11px] leading-relaxed text-slate-400">{picked.synopsis}</p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={shuffle}
                disabled={candidates.length <= 1}
                className="touch-btn inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <Dices className="h-3.5 w-3.5 text-purple-400" />
                <span>{t('quickWatch.another', { count: fmtNum(candidates.length) })}</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateEpisode(picked.id, (picked.watchedEps || 0) + 1)}
                className="touch-btn inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                <Plus className="h-3 w-3" />
                <span>{t('quickWatch.watchedOne')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
