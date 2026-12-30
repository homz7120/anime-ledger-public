import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, CheckSquare, Loader2, Lock, ShieldBan, ShieldCheck, Square, Tags, X } from 'lucide-react';
import type { AnimeCategory, AnimeItem, CategorySystem } from '../types';
import {
  buildRecategorizeProposals,
  findBlockedRecategorizeItems,
  getAssignableCategoryList,
  getCategoryMeta,
  normalizeAnimeGenres,
  type BlockedRecategorizeItem,
  type RecategorizeMetadataInput,
} from '../lib/categories';
import { fetchAniListGenresForItems } from '../services/anilist';
import { useModalBehavior } from '../hooks/useModalBehavior';

function resolveAnimeAnilistId(anime: AnimeItem): number | null {
  if (anime.anilistId != null && Number.isFinite(Number(anime.anilistId)) && Number(anime.anilistId) > 0) {
    return Math.trunc(Number(anime.anilistId));
  }
  const primary = anime.seasonProgress?.find(
    sp => sp.includeInSeriesTotal !== false && sp.anilistId != null && sp.anilistId > 0
  );
  if (primary?.anilistId) return Math.trunc(primary.anilistId);
  const firstWithId = anime.seasonProgress?.find(sp => sp.anilistId != null && sp.anilistId > 0);
  return firstWithId?.anilistId ? Math.trunc(firstWithId.anilistId) : null;
}

interface RecategorizeModalProps {
  isOpen: boolean;
  onClose: () => void;
  animeList: AnimeItem[];
  categorySystem?: CategorySystem;
  onApplyCategories: (
    approvedByAnimeId: Map<number, AnimeCategory>,
    genresByAnimeId?: Map<number, string[]>
  ) => Promise<number>;
  contentFilterAllowlist?: number[];
  contentFilterBlocklist?: number[];
  onAllowAnilistId?: (anilistId: number) => void;
  onBlockAnilistId?: (anilistId: number) => void;
}

export const RecategorizeModal: React.FC<RecategorizeModalProps> = ({
  isOpen,
  onClose,
  animeList,
  categorySystem = 'expanded' as CategorySystem,
  onApplyCategories,
  contentFilterAllowlist = [],
  contentFilterBlocklist = [],
  onAllowAnilistId,
  onBlockAnilistId,
}) => {
  const [preserveCuratedBuckets, setPreserveCuratedBuckets] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [applying, setApplying] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [metadataById, setMetadataById] = useState<Map<number, RecategorizeMetadataInput>>(
    () => new Map()
  );
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [overrides, setOverrides] = useState<Map<number, AnimeCategory>>(() => new Map());

  const abortRef = useRef<AbortController | null>(null);
  const pendingAutoSelectIdsRef = useRef<Set<number>>(new Set());
  useModalBehavior(isOpen, onClose);

  const contentFilterOverrides = useMemo(
    () => ({
      allowlist: contentFilterAllowlist,
      blocklist: contentFilterBlocklist,
    }),
    [contentFilterAllowlist, contentFilterBlocklist]
  );

  useEffect(() => {
    if (!isOpen && abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setScanning(false);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const secretCount = useMemo(
    () => animeList.filter(a => a.category === 'secret').length,
    [animeList]
  );

  const proposals = useMemo(() => {
    if (!hasScanned) return [];
    return buildRecategorizeProposals(animeList, metadataById, {
      preserveCuratedBuckets,
      contentFilterOverrides,
      categorySystem,
    });
  }, [hasScanned, animeList, metadataById, preserveCuratedBuckets, contentFilterOverrides, categorySystem]);

  const blockedItems = useMemo(() => {
    if (!hasScanned) return [];
    return findBlockedRecategorizeItems(animeList, metadataById, contentFilterOverrides);
  }, [hasScanned, animeList, metadataById, contentFilterOverrides]);

  const cleanGenresById = useMemo(() => {
    const out = new Map<number, string[]>();
    if (!hasScanned) return out;
    const blockedIdSet = new Set(blockedItems.map(b => b.animeId));
    for (const anime of animeList) {
      if (anime.category === 'secret' || blockedIdSet.has(anime.id)) continue;
      const meta = metadataById.get(anime.id);
      if (!meta || !Array.isArray(meta.genres) || meta.genres.length === 0) continue;
      const cleaned = normalizeAnimeGenres(meta.genres);
      if (cleaned.length > 0) out.set(anime.id, cleaned);
    }
    return out;
  }, [hasScanned, animeList, metadataById, blockedItems]);

  const missingGenresCount = useMemo(() => {
    if (!hasScanned) return 0;
    let count = 0;
    for (const anime of animeList) {
      if (anime.category === 'secret') continue;
      const incoming = cleanGenresById.get(anime.id);
      if (!incoming || incoming.length === 0) continue;
      const existing = normalizeAnimeGenres(anime.genres);
      if (
        incoming.length !== existing.length ||
        incoming.some((g, idx) => g !== existing[idx])
      ) {
        count++;
      }
    }
    return count;
  }, [hasScanned, animeList, cleanGenresById]);

  useEffect(() => {
    if (!hasScanned) return;
    setSelectedIds(prev => {
      const validIds = new Set(proposals.map(p => p.animeId));
      const next = new Set<number>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
      }
      if (pendingAutoSelectIdsRef.current.size > 0) {
        for (const pendingId of Array.from<number>(pendingAutoSelectIdsRef.current)) {
          if (validIds.has(pendingId)) {
            next.add(pendingId);
            pendingAutoSelectIdsRef.current.delete(pendingId);
          }
        }
      }
      return next;
    });
  }, [hasScanned, proposals]);

  const assignableOptions = useMemo(() => {
    const extras = proposals.map(p => p.proposedCategory);
    return getAssignableCategoryList(extras, categorySystem);
  }, [proposals, categorySystem]);

  if (!isOpen) return null;

  const handleIncludeBlocked = (item: BlockedRecategorizeItem) => {
    if (!item.overridable || item.anilistId == null || !onAllowAnilistId) return;
    pendingAutoSelectIdsRef.current.add(item.animeId);
    onAllowAnilistId(item.anilistId);
  };

  const handleBlockPermanently = (item: BlockedRecategorizeItem) => {
    if (!item.overridable || item.anilistId == null || !onBlockAnilistId) return;
    pendingAutoSelectIdsRef.current.delete(item.animeId);
    onBlockAnilistId(item.anilistId);
  };

  const handleScan = async () => {
    if (scanning) return;
    const targets = animeList
      .filter(a => a.category !== 'secret' && Boolean(a.nameEn || a.name))
      .map(a => ({
        key: a.id,
        title: a.nameEn || a.name,
        anilistId: resolveAnimeAnilistId(a),
        malId: a.malId ?? null,
      }));
    const targetById = new Map<number, (typeof targets)[number]>(
      targets.map(t => [t.key, t] as const)
    );

    const controller = new AbortController();
    abortRef.current = controller;
    setScanning(true);
    setScanError(null);
    setProgress({ done: 0, total: targets.length });

    try {
      const fetched = await fetchAniListGenresForItems(targets, {
        signal: controller.signal,
        contentFilterOverrides,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      if (controller.signal.aborted) return;

      const nextMeta = new Map<number, RecategorizeMetadataInput>();
      fetched.forEach((info, id) => {
        nextMeta.set(id, {
          anilistId: info.anilistId ?? targetById.get(id)?.anilistId ?? null,
          genres: info.genres,
          tags: info.tags,
          isAdult: info.isAdult,
          seasonYear: info.seasonYear,
          description: info.description,
          matchedTitle: info.matchedTitle,
        });
      });

      setMetadataById(nextMeta);
      setHasScanned(true);
      setOverrides(new Map());

      const initialProposals = buildRecategorizeProposals(animeList, nextMeta, {
        preserveCuratedBuckets,
        contentFilterOverrides,
        categorySystem,
      });
      setSelectedIds(new Set(initialProposals.map(p => p.animeId)));
    } catch {
      if (!controller.signal.aborted) {
        setScanError('تعذر إكمال الفحص عبر AniList. بقيت جميع بياناتك كما هي دون أي تغيير.');
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setScanning(false);
    }
  };

  const handleCancelScan = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setScanning(false);
  };

  const toggleItem = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelectedIds(new Set(proposals.map(p => p.animeId)));
  };

  const handleClearAll = () => {
    setSelectedIds(new Set());
  };

  const handleApply = async () => {
    if (applying || (selectedIds.size === 0 && missingGenresCount === 0)) return;
    const approved = new Map<number, AnimeCategory>();
    for (const p of proposals) {
      if (!selectedIds.has(p.animeId)) continue;
      approved.set(p.animeId, overrides.get(p.animeId) ?? p.proposedCategory);
    }
    if (approved.size === 0 && cleanGenresById.size === 0) return;
    setApplying(true);
    try {
      await onApplyCategories(approved, cleanGenresById);
      onClose();
    } finally {
      setApplying(false);
    }
  };

  const progressPct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 dir-rtl"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="إعادة التصنيف الآمن"
    >
      <div
        className="flex max-h-[92dvh] sm:max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-purple-500/35 bg-slate-900 shadow-2xl animate-sheetUp sm:animate-fadeIn"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 sm:px-5 sm:py-4 shrink-0 bg-slate-900">
          <div className="flex items-center gap-2 text-purple-200 text-sm sm:text-base font-bold min-w-0">
            <Tags className="w-5 h-5 text-purple-400 shrink-0" />
            <span className="truncate">إعادة التصنيف الآمن (معاينة قبل التطبيق)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="touch-btn inline-flex items-center justify-center text-slate-400 hover:text-slate-100 p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-3 text-xs text-emerald-200 flex items-start gap-2.5 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <strong>حماية كاملة للبيانات:</strong>{' '}
              {categorySystem === 'legacy'
                ? 'في الوضع الكلاسيكي المحدود يُحفظ التصنيف الكلاسيكي في حقل منفصل دون تغيير التصنيف الموسّع الأصلي.'
                : 'يعدّل هذا الإجراء حقلي «التصنيف» و«وسوم التصنيفات (genres)» فقط دون المساس بالحلقات أو التقييمات أو الحالات أو المواسم.'}{' '}
              {secretCount > 0 && `كما يتجاهل أعمال «طي الكتمان» بالكامل (${secretCount} عمل محمي).`}
              <span className="inline-flex items-center ms-2 rounded-md border border-purple-500/40 bg-purple-950/60 px-2 py-0.5 text-[10px] font-semibold text-purple-200 align-middle">
                {categorySystem === 'legacy' ? 'النظام الكلاسيكي المحدود' : 'النظام الموسّع'}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={preserveCuratedBuckets}
                onChange={e => setPreserveCuratedBuckets(e.target.checked)}
                className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-purple-600 cursor-pointer"
              />
              <span>الاحتفاظ بالتصنيفات اليدوية المخصصة (كلاسيكيات / عمالقة)</span>
            </label>

            {scanning ? (
              <button
                type="button"
                onClick={handleCancelScan}
                className="touch-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/50 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>إيقاف الفحص</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleScan}
                className="touch-btn inline-flex items-center justify-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-purple-900/30 cursor-pointer shrink-0"
              >
                <Tags className="w-3.5 h-3.5" />
                <span>{hasScanned ? 'إعادة فحص التصنيفات' : 'فحص التصنيفات عبر AniList'}</span>
              </button>
            )}
          </div>

          {scanning && (
            <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center justify-between text-[11px] text-slate-300 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-400" />
                  <span>جاري الفحص بالدفعات:</span>
                  <span dir="ltr" className="font-mono font-bold text-purple-200">
                    {progress.done} / {progress.total}
                  </span>
                </span>
                <span>{progressPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-l from-purple-500 to-cyan-400 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {scanError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-200">
              {scanError}
            </div>
          )}

          {hasScanned && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                <span className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-slate-300">
                  المفحوصة: <strong>{metadataById.size}</strong>
                </span>
                <span className="rounded-lg border border-cyan-500/30 bg-cyan-950/35 px-2.5 py-1 text-cyan-200">
                  اقتراحات التغيير: <strong>{proposals.length}</strong>
                </span>
                <span className="rounded-lg border border-purple-500/30 bg-purple-950/35 px-2.5 py-1 text-purple-200">
                  المحددة: <strong>{selectedIds.size}</strong>
                </span>
                {missingGenresCount > 0 && (
                  <span className="rounded-lg border border-emerald-500/30 bg-emerald-950/35 px-2.5 py-1 text-emerald-200">
                    وسوم جديدة: <strong>{missingGenresCount}</strong>
                  </span>
                )}
                {blockedItems.length > 0 && (
                  <span className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1 text-rose-200">
                    محظور (تُخطي): <strong>{blockedItems.length}</strong>
                  </span>
                )}
                {secretCount > 0 && (
                  <span className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-slate-400">
                    طي الكتمان محمية: <strong>{secretCount}</strong>
                  </span>
                )}
              </div>

              {proposals.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="touch-chip inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                  >
                    <CheckSquare className="w-3.5 h-3.5" /> تحديد الكل
                  </button>
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="touch-chip inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" /> إلغاء الكل
                  </button>
                </div>
              )}
            </div>
          )}

          {hasScanned && blockedItems.length > 0 && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-950/25 p-3 space-y-2.5 text-xs text-rose-200">
              <div className="font-bold">
                تم تخطي {blockedItems.length} عمل لاحتوائه على محتوى محظور أو حظر يدوي دون تعديل السجل تلقائياً:
              </div>
              <div className="space-y-1.5">
                {blockedItems.map(item => (
                  <div
                    key={item.animeId}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-950/60 px-2.5 py-2 text-[11px]"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="font-semibold text-rose-100">{item.name}</span>
                      {item.nameEn && item.nameEn !== item.name && (
                        <span className="font-mono text-[10px] text-rose-300/80 truncate">{item.nameEn}</span>
                      )}
                      <span className="font-mono text-[10px] rounded border border-rose-500/35 bg-rose-900/40 px-1.5 py-0.5 text-rose-200">
                        {item.reason}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {item.severity === 'hard' ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-950 px-2 py-1 text-[10px] font-semibold text-rose-300">
                          <Lock className="w-3 h-3" />
                          <span>حظر دائم (غير قابل للاستثناء)</span>
                        </span>
                      ) : item.overridable && item.anilistId != null ? (
                        <>
                          {item.severity === 'user-blocklist' && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-900/50 px-2 py-1 text-[10px] font-semibold text-rose-200">
                              <ShieldBan className="w-3 h-3" />
                              <span>محظور نهائياً</span>
                            </span>
                          )}
                          {onAllowAnilistId && (
                            <button
                              type="button"
                              onClick={() => handleIncludeBlocked(item)}
                              className="touch-chip inline-flex items-center gap-1 rounded-md border border-emerald-500/45 bg-emerald-950/60 hover:bg-emerald-900/70 px-2 py-1 text-[10px] font-semibold text-emerald-200 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>استثناء وإدراج</span>
                            </button>
                          )}
                          {item.severity === 'soft' && onBlockAnilistId && (
                            <button
                              type="button"
                              onClick={() => handleBlockPermanently(item)}
                              className="touch-chip inline-flex items-center gap-1 rounded-md border border-rose-500/45 bg-rose-950 hover:bg-rose-900/80 px-2 py-1 text-[10px] font-semibold text-rose-200 cursor-pointer"
                            >
                              <ShieldBan className="w-3 h-3" />
                              <span>حظر نهائي</span>
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="text-[10px] text-rose-300/80">لا يتوفر معرّف AniList للاستثناء</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!hasScanned && !scanning ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-400 space-y-1.5">
              <p>اضغط على <strong>«فحص التصنيفات عبر AniList»</strong> لمعاينة التصنيفات المقترحة دون تعديل أي سجل.</p>
              <p className="text-[11px] text-slate-500">يمكنك مراجعة وتعديل أي تصنيف مقترح قبل الضغط على تطبيق.</p>
            </div>
          ) : hasScanned && proposals.length === 0 ? (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/15 p-8 text-center text-xs text-emerald-200">
              {missingGenresCount > 0
                ? `جميع التصنيفات الرئيسية متوافقة، لكن توجد وسوم تصنيفات فرعية (genres) جديدة جاهزة للحفظ على ${missingGenresCount} عمل.`
                : 'جميع الأعمال المفحوصة مصنّفة بشكل متوافق حالياً — لا توجد تغييرات مقترحة.'}
            </div>
          ) : (
            <div className="space-y-2">
              {proposals.map(p => {
                const checked = selectedIds.has(p.animeId);
                const currentMeta = getCategoryMeta(p.currentCategory);
                const effectiveCat = overrides.get(p.animeId) ?? p.proposedCategory;
                const proposedMeta = getCategoryMeta(effectiveCat);
                return (
                  <div
                    key={p.animeId}
                    className={`flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border p-3 transition-colors ${
                      checked
                        ? 'border-purple-500/45 bg-purple-950/15'
                        : 'border-slate-800 bg-slate-950/50 opacity-75'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-2.5 flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleItem(p.animeId)}
                        aria-label={`تحديد ${p.name}`}
                        className="mt-1 sm:mt-0 h-4 w-4 shrink-0 rounded border-slate-700 bg-slate-900 accent-purple-600 cursor-pointer"
                      />
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          width={36}
                          height={52}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="h-[52px] w-9 shrink-0 rounded object-cover border border-slate-800 bg-slate-900"
                        />
                      ) : (
                        <div className="h-[52px] w-9 shrink-0 rounded border border-slate-800 bg-slate-900 flex items-center justify-center text-xs text-slate-600">
                          ◆
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-xs font-bold text-slate-100 truncate">{p.name}</div>
                        {p.nameEn && p.nameEn !== p.name && (
                          <div className="text-[10px] font-mono text-slate-500 truncate">{p.nameEn}</div>
                        )}
                        {p.genres.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {p.genres.map(g => (
                              <span
                                key={g}
                                className="rounded-full border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[9px] text-slate-300"
                              >
                                {getCategoryMeta(g).label}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 pr-6 sm:pr-0">
                      <span
                        className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold whitespace-nowrap"
                        style={{
                          color: currentMeta.hex,
                          borderColor: `${currentMeta.hex}45`,
                          backgroundColor: `${currentMeta.hex}14`,
                        }}
                      >
                        <span>{currentMeta.icon}</span>
                        <span>{currentMeta.label}</span>
                      </span>
                      <span className="text-slate-500 text-xs">←</span>
                      <select
                        value={effectiveCat}
                        onChange={e => {
                          const nextVal = e.target.value as AnimeCategory;
                          setOverrides(prev => {
                            const next = new Map(prev);
                            next.set(p.animeId, nextVal);
                            return next;
                          });
                        }}
                        aria-label={`التصنيف المقترح لـ ${p.name}`}
                        className="rounded-lg border px-2 py-1.5 text-base sm:text-xs font-semibold bg-slate-950 focus:outline-none cursor-pointer"
                        style={{
                          color: proposedMeta.hex,
                          borderColor: `${proposedMeta.hex}65`,
                        }}
                      >
                        {assignableOptions.map(catKey => {
                          const m = getCategoryMeta(catKey);
                          return (
                            <option key={catKey} value={catKey} className="bg-slate-900 text-slate-100">
                              {m.icon} {m.label}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="shrink-0 flex items-center justify-end gap-2 border-t border-slate-800 bg-slate-950/95 px-4 sm:px-5 py-3 safe-pb">
          <button
            type="button"
            onClick={onClose}
            className="touch-btn rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-medium text-slate-200 cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={applying || scanning || (selectedIds.size === 0 && missingGenresCount === 0)}
            className="touch-btn inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed px-5 py-2 text-xs font-bold text-white cursor-pointer"
          >
            {applying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            <span>
              {selectedIds.size > 0 && missingGenresCount > 0
                ? `تطبيق التصنيفات (${selectedIds.size}) وحفظ الوسوم (${missingGenresCount})`
                : selectedIds.size > 0
                  ? `تطبيق التصنيفات المحددة (${selectedIds.size})`
                  : `حفظ وسوم التصنيفات (${missingGenresCount})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
