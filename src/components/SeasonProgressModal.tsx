import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Check, Clock3, DownloadCloud, Film, Loader2, Plus,
  RefreshCw, Save, Trash2, Tv, X,
} from 'lucide-react';
import { AnimeItem, AnimeSeasonProgress } from '../types';
import { fetchAnimeSeasonProgress } from '../services/anilist';
import { reconcileSeasonProgress } from '../lib/animeList';
import { useModalBehavior } from '../hooks/useModalBehavior';

interface Props {
  anime: AnimeItem;
  onClose: () => void;
  onSave: (id: number, parts: AnimeSeasonProgress[]) => void;
}

const FORMAT_LABELS: Record<string, string> = {
  TV: 'مسلسل تلفزيوني',
  TV_SHORT: 'موسم قصير',
  ONA: 'ويب',
  OVA: 'OVA',
  MOVIE: 'فيلم',
  SPECIAL: 'حلقة خاصة',
  CUSTOM: 'جزء مخصص',
};

function legacyRow(anime: AnimeItem): AnimeSeasonProgress {
  return {
    key: `manual:legacy:${anime.id}`,
    anilistId: null,
    title: anime.nameEn || anime.name,
    format: 'TV',
    startDate: null,
    status: null,
    episodes: Math.max(0, Number(anime.episodes) || 0),
    episodeMinutes: anime.episodeMinutes ?? null,
    releasedEpisodes: anime.releasedEpisodes ?? (anime.status === 'done' && anime.episodes > 0 ? anime.episodes : null),
    watchedEpisodes: Math.max(0, Number(anime.watchedEps) || 0),
    includeInSeriesTotal: true,
    source: 'Manual',
  };
}

function clampInt(value: number, max: number): number {
  return Math.max(0, Math.min(Math.max(0, max), Math.trunc(Number.isFinite(value) ? value : 0)));
}

export const SeasonProgressModal: React.FC<Props> = ({ anime, onClose, onSave }) => {
  const [rows, setRows] = useState<AnimeSeasonProgress[]>(
    () => anime.seasonProgress?.length ? anime.seasonProgress.map(row => ({ ...row })) : [legacyRow(anime)],
  );
  const [loading, setLoading] = useState(false);
  const [loadedFromApi, setLoadedFromApi] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const requestRef = useRef<AbortController | null>(null);
  useModalBehavior(true, onClose);

  const metrics = useMemo(() => {
    const counted = rows.filter(row => row.includeInSeriesTotal);
    return counted.reduce((totals, row) => ({
      expected: totals.expected + Math.max(0, row.episodes, row.releasedEpisodes ?? 0),
      released: totals.released + Math.max(0, row.releasedEpisodes ?? 0),
      watched: totals.watched + Math.max(0, row.watchedEpisodes),
    }), { expected: 0, released: 0, watched: 0 });
  }, [rows]);
  const unknownReleasedParts = rows.filter(row => row.releasedEpisodes == null).length;

  const remaining = Math.max(0, metrics.expected - metrics.watched);
  const estimatedMinutes = rows.reduce((sum, row) => sum + Math.max(0, row.watchedEpisodes) * (Number(row.episodeMinutes) >= 1 ? Number(row.episodeMinutes) : 23), 0);
  const estimatedDuration = `${Math.floor(estimatedMinutes / 60).toLocaleString('ar-EG')} س ${Math.round(estimatedMinutes % 60).toLocaleString('ar-EG')} د`;
  const percent = metrics.expected > 0
    ? Math.min(100, Math.round(metrics.watched / metrics.expected * 100))
    : 0;

  const loadFromSource = async (force = false, controller: AbortController) => {
    if (controller.signal.aborted || requestRef.current !== controller) return;
    setLoading(true);
    setError(null);
    try {
      const fetched = await fetchAnimeSeasonProgress({
        key: anime.id,
        title: anime.nameEn || anime.name,
        anilistId: anime.anilistId ?? null,
        malId: anime.malId ?? null,
      }, { signal: controller.signal });
      if (controller.signal.aborted || requestRef.current !== controller || dirtyRef.current) return;
      if (fetched.length > 0) {
        const merged = reconcileSeasonProgress(
          { ...anime, seasonProgress: force ? rows : (anime.seasonProgress?.length ? anime.seasonProgress : null) },
          fetched,
        );
        setRows(merged);
        setLoadedFromApi(true);
        dirtyRef.current = false;
        setDirty(false);
        setError(null);
      } else {
        setError('لم يعثر AniList على سلسلة مواسم مؤكدة لهذا الاسم. يمكنك تعديل الجزء الحالي أو إضافة المواسم يدوياً.');
        if (!rows.length) setRows([legacyRow(anime)]);
      }
    } catch (err) {
      if (controller.signal.aborted || requestRef.current !== controller) return;
      setError(err instanceof Error ? err.message : 'تعذر جلب المواسم الآن. بقيت بياناتك الحالية محفوظة.');
    } finally {
      if (requestRef.current === controller) setLoading(false);
    }
  };

  useEffect(() => {
    dirtyRef.current = false;
    setDirty(false);
    if (anime.seasonProgress?.length) {
      setRows(anime.seasonProgress.map(row => ({ ...row })));
      setLoadedFromApi(anime.seasonProgress.some(row => row.source === 'AniList'));
    } else {
      setRows([legacyRow(anime)]);
      setLoadedFromApi(false);
    }
    const controller = new AbortController();
    requestRef.current = controller;
    void loadFromSource(false, controller);
    return () => controller.abort();
    // تحميل المصدر مرة واحدة لكل عمل مختار فقط، لا عند كل تعديل في النموذج.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anime.id]);

  const editRow = (key: string, patch: Partial<AnimeSeasonProgress>, metadataEdited = false) => {
    dirtyRef.current = true;
    setDirty(true);
    setRows(current => current.map(row => {
      if (row.key !== key) return row;
      const next = { ...row, ...patch };
      if (metadataEdited) next.source = 'Manual';
      next.episodes = clampInt(Number(next.episodes), 10000);
      next.releasedEpisodes = next.releasedEpisodes == null
        ? null
        : clampInt(Number(next.releasedEpisodes), next.episodes || 10000);
      next.watchedEpisodes = clampInt(Number(next.watchedEpisodes), next.episodes || 10000);
      return next;
    }));
  };

  const addManualPart = () => {
    const key = `manual:${anime.id}:${Date.now()}`;
    setRows(current => [...current, {
      key,
      anilistId: null,
      title: `جزء مخصص ${current.length + 1}`,
      format: 'CUSTOM',
      startDate: null,
      status: 'Manual',
      episodes: 0,
      releasedEpisodes: null,
      watchedEpisodes: 0,
      episodeMinutes: null,
      includeInSeriesTotal: true,
      source: 'Manual',
    }]);
    dirtyRef.current = true;
    setDirty(true);
  };

  const refreshFromSource = () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    void loadFromSource(true, controller);
  };

  const completePart = (row: AnimeSeasonProgress) => {
    const available = row.releasedEpisodes != null
      ? row.releasedEpisodes
      : row.status === 'FINISHED' ? row.episodes : 0;
    if (available <= 0) return;
    editRow(row.key, { watchedEpisodes: available }, false);
  };

  const removeManualPart = (key: string) => {
    setRows(current => current.filter(row => row.key !== key));
    dirtyRef.current = true;
    setDirty(true);
  };

  const save = () => {
    dirtyRef.current = false;
    onSave(anime.id, rows);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/85 p-0 sm:p-5 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="season-progress-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-cyan-500/25 bg-slate-950 shadow-2xl animate-sheetUp sm:animate-fadeIn"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 bg-slate-900/80 p-4 sm:p-5">
          <div className="min-w-0">
            <h2 id="season-progress-title" className="flex items-center gap-2 text-base font-bold text-cyan-200 sm:text-lg">
              <Tv className="h-5 w-5 shrink-0" /> تقدم المواسم والحلقات
            </h2>
            <p className="mt-1 truncate text-xs text-slate-400">{anime.name} · {anime.nameEn}</p>
            <p className="mt-1 text-[10px] text-slate-500">التقدم لكل موسم مستقل، ويُجمع تلقائياً في إحصاءات السجل. الأفلام والحلقات الخاصة لا تدخل في إجمالي حلقات المسلسل افتراضياً.</p>
          </div>
          <button type="button" onClick={onClose} className="touch-btn inline-flex items-center justify-center rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0" aria-label="إغلاق">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 border-b border-slate-800 p-3 sm:grid-cols-4 sm:p-4">
          {[
            { label: 'إجمالي الحلقات المعروفة', value: metrics.expected, icon: <Tv className="h-4 w-4 text-cyan-300" /> },
            { label: 'الحلقات التي صدرت', value: metrics.released, icon: <DownloadCloud className="h-4 w-4 text-emerald-300" /> },
            { label: 'شاهدتها', value: metrics.watched, icon: <Check className="h-4 w-4 text-violet-300" /> },
            { label: 'المتبقي للمشاهدة', value: remaining, icon: <Clock3 className="h-4 w-4 text-amber-300" /> },
            { label: 'وقت المشاهدة التقديري', value: estimatedDuration, icon: <Clock3 className="h-4 w-4 text-fuchsia-300" /> },
          ].map(metric => (
            <div key={metric.label} className="rounded-xl border border-slate-800 bg-slate-900/65 p-3">
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400">{metric.icon}{metric.label}</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-slate-100">{metric.value.toLocaleString('ar-EG')}</div>
            </div>
          ))}
        </div>

        {unknownReleasedParts > 0 && (
          <p className="px-4 pt-2 text-[10px] leading-relaxed text-amber-200 sm:px-5">
            عدد الحلقات الصادرة غير متوفر من المصدر لـ {unknownReleasedParts.toLocaleString('ar-EG')} من الأجزاء. يظهر كـ «غير معروف» بدل افتراض صفر أو اعتبار جميع الحلقات المخططة صادرة.
          </p>
        )}

        <div className="px-4 pt-3 sm:px-5">
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="text-slate-400">نسبة المشاهدة من إجمالي الحلقات المدرجة</span>
            <strong className="text-cyan-200">{percent.toLocaleString('ar-EG')}%</strong>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-violet-500 transition-all" style={{ width: `${percent}%` }} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-5">
          <button type="button" onClick={refreshFromSource} disabled={loading} className="touch-btn inline-flex items-center gap-1.5 rounded-lg border border-cyan-700/40 bg-cyan-950/35 px-3 py-2 text-[11px] font-medium text-cyan-200 hover:bg-cyan-900/50 disabled:opacity-50 cursor-pointer">
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            تحديث المواسم من AniList
          </button>
          <button type="button" onClick={addManualPart} className="touch-btn inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-[11px] font-medium text-slate-200 hover:bg-slate-800 cursor-pointer">
            <Plus className="h-3.5 w-3.5" /> إضافة موسم / أرك يدوي
          </button>
          <span className="text-[10px] text-slate-500">
            {loadedFromApi ? 'بيانات المواسم من AniList؛ التقدم محفوظ محلياً.' : 'لم يتم ربط المواسم بعد؛ يمكنك التحرير يدوياً أو جلب البيانات.'}
          </span>
        </div>

        {error && (
          <div className="mx-4 mb-2 flex items-start gap-2 rounded-lg border border-amber-700/30 bg-amber-950/20 p-3 text-[11px] text-amber-200 sm:mx-5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 sm:px-5">
          <div className="space-y-3">
            {rows.map((row, index) => {
              const donePct = row.episodes > 0 ? Math.min(100, Math.round(row.watchedEpisodes / row.episodes * 100)) : 0;
              const isMovie = row.format === 'MOVIE';
              return (
                <article key={row.key} className="rounded-xl border border-slate-800 bg-slate-900/55 p-3 sm:p-4">
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      {isMovie ? <Film className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" /> : <Tv className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-xs text-slate-100">#{(index + 1).toLocaleString('ar-EG')}</strong>
                          <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-[9px] text-slate-400">{FORMAT_LABELS[row.format || ''] || row.format || 'نوع غير معروف'}</span>
                          <span className={`rounded-md border px-2 py-0.5 text-[9px] ${row.source === 'AniList' ? 'border-cyan-700/35 bg-cyan-950/30 text-cyan-200' : 'border-violet-700/35 bg-violet-950/30 text-violet-200'}`}>{row.source === 'AniList' ? 'AniList' : 'تخصيص يدوي'}</span>
                          {row.startDate && <span className="text-[10px] text-slate-500">{row.startDate.slice(0, 4)}</span>}
                        </div>
                        <input value={row.title} onChange={e => editRow(row.key, { title: e.target.value }, true)} aria-label="عنوان الموسم" className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs font-semibold text-slate-100 focus:border-cyan-500 focus:outline-none" />
                        {row.status && <div className="mt-1 text-[10px] text-slate-500">حالة المصدر: {row.status}{row.nextEpisode ? ` · الحلقة القادمة ${row.nextEpisode}` : ''}</div>}
                        <div className="mt-2 h-1.5 max-w-md overflow-hidden rounded-full bg-slate-800">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${donePct}%` }} />
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {row.source === 'Manual' && (
                        <button onClick={() => removeManualPart(row.key)} className="rounded-md p-1.5 text-rose-300 hover:bg-rose-950/40" title="حذف الجزء اليدوي">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                      <button onClick={() => completePart(row)} disabled={row.releasedEpisodes === 0 || (row.releasedEpisodes == null && row.status !== 'FINISHED')} title={row.releasedEpisodes === 0 ? 'لم تصدر حلقات بعد بحسب المصدر' : row.releasedEpisodes == null && row.status !== 'FINISHED' ? 'المصدر لا يوفر عدد الحلقات الصادرة' : undefined} className="rounded-md border border-emerald-800/50 px-2 py-1.5 text-[10px] text-emerald-200 hover:bg-emerald-950/30 disabled:cursor-not-allowed disabled:opacity-40">تحديد الحلقات الصادرة كمشاهدة</button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="text-[10px] text-slate-400">
                      إجمالي حلقات الجزء
                      <input type="number" min={0} max={10000} value={row.episodes} onChange={e => editRow(row.key, { episodes: Number(e.target.value), releasedEpisodes: row.releasedEpisodes == null ? null : Math.min(row.releasedEpisodes, Number(e.target.value) || 0), watchedEpisodes: Math.min(row.watchedEpisodes, Number(e.target.value) || 0) }, true)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100" />
                    </label>
                    <label className="text-[10px] text-slate-400">
                      الحلقات الصادرة
                      <input type="number" min={0} max={Math.max(row.episodes, row.releasedEpisodes ?? 0)} value={row.releasedEpisodes ?? ''} placeholder="غير معروف" onChange={e => editRow(row.key, { releasedEpisodes: e.target.value === '' ? null : Number(e.target.value) }, true)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100" />
                    </label>
                    <label className="text-[10px] text-slate-400">
                      مدة الحلقة بالدقائق (أو مدة الفيلم)
                      <input type="number" min={1} max={300} value={row.episodeMinutes ?? ''} placeholder="23 تقديري" onChange={e => editRow(row.key, { episodeMinutes: e.target.value === '' ? null : Number(e.target.value) }, true)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100" />
                    </label>
                    <label className="text-[10px] text-slate-400">
                      حلقات شاهدتها
                      <input type="number" min={0} max={row.episodes > 0 ? Math.max(row.episodes, row.watchedEpisodes) : undefined} value={row.watchedEpisodes} onChange={e => editRow(row.key, { watchedEpisodes: Number(e.target.value) }, false)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100" />
                    </label>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-slate-500">
                    <span>وقت هذا الجزء: <b className="text-fuchsia-200">{Math.floor(row.watchedEpisodes * (Number(row.episodeMinutes) >= 1 ? Number(row.episodeMinutes) : 23) / 60).toLocaleString('ar-EG')} س {Math.round(row.watchedEpisodes * (Number(row.episodeMinutes) >= 1 ? Number(row.episodeMinutes) : 23) % 60).toLocaleString('ar-EG')} د</b></span>
                    <span>{row.episodeMinutes ? 'مدة مصدر/يدوية' : 'الافتراضي 23 دقيقة لكل وحدة مشاهدة'}</span>
                  </div>
                  <label className="mt-3 flex cursor-pointer items-center gap-2 text-[10px] text-slate-300">
                    <input type="checkbox" checked={row.includeInSeriesTotal} onChange={e => editRow(row.key, { includeInSeriesTotal: e.target.checked }, true)} className="accent-cyan-500" />
                    احتساب هذا الجزء ضمن إجمالي حلقات السلسلة والإحصاءات
                  </label>
                  {row.releasedEpisodes != null && row.watchedEpisodes > row.releasedEpisodes && (
                    <div className="mt-2 flex items-center gap-1.5 text-[10px] text-amber-300"><AlertTriangle className="h-3.5 w-3.5" />عدد ما سجلته كمشاهد أكبر من عدد الحلقات الصادرة في المصدر؛ راجع العدد أو بيانات الإصدار.</div>
                  )}
                </article>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-900/80 p-3 sm:p-4 safe-pb">
          <p className="text-[10px] text-slate-500">{dirty ? 'لديك تعديلات لم تُحفظ بعد.' : 'التغييرات لا تُحفظ حتى تضغط حفظ التقدم.'}</p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="touch-btn rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer">إلغاء</button>
            <button type="button" onClick={save} disabled={loading && rows.length === 0} className="touch-btn inline-flex items-center gap-1.5 rounded-lg bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-600 disabled:opacity-50 cursor-pointer">
              <Save className="h-4 w-4" /> حفظ التقدم
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
