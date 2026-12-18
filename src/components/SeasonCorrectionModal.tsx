import React, { useState } from 'react';
import { AnimeItem, AnimeSeason } from '../types';
import { findKnownSeasonBreakdown } from '../data/knownSeasonBreakdowns';
import {
  deduplicateSeasonsList,
  isGenericSeasonTitle,
  smartAutoCorrectAnimeSeasons,
} from '../lib/animeList';
import {
  X,
  Sparkles,
  Check,
  Trash2,
  Plus,
  AlertTriangle,
  RotateCcw,
  Layers,
  Wrench,
} from 'lucide-react';

interface SeasonCorrectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  anime: AnimeItem;
  onSave: (updatedItem: AnimeItem) => void;
  onShowToast?: (msg: string) => void;
}

export const SeasonCorrectionModal: React.FC<SeasonCorrectionModalProps> = ({
  isOpen,
  onClose,
  anime,
  onSave,
  onShowToast,
}) => {
  const known = findKnownSeasonBreakdown(anime);

  const [seasons, setSeasons] = useState<AnimeSeason[]>(() => {
    return anime.seasons && anime.seasons.length > 0
      ? deduplicateSeasonsList(anime.seasons.map(s => ({ ...s })), known)
      : [
          {
            id: `season_${anime.id}_1`,
            title: known && known[0] ? known[0].title : 'الموسم 1',
            episodes: known && known[0] ? known[0].episodes : (anime.episodes > 0 ? anime.episodes : 0),
            watchedEps: anime.watchedEps || 0,
            airingStatus: 'FINISHED',
            format: 'TV',
          },
        ];
  });

  if (!isOpen) return null;

  // تطبيق التوزيع الرسمي المعتمد تلقائياً
  const handleApplyOfficialBreakdown = () => {
    const corrected = smartAutoCorrectAnimeSeasons(anime);
    if (corrected.seasons) {
      setSeasons(corrected.seasons);
      onShowToast?.('✨ تم استيراد وتطبيق التسميات والحلقات الرسمية المعتمدة!');
    }
  };

  const handleUpdateSeason = (seasonId: string, updates: Partial<AnimeSeason>) => {
    setSeasons(prev =>
      prev.map(s => {
        if (s.id !== seasonId) return s;
        const eps = updates.episodes !== undefined ? Math.max(1, updates.episodes) : s.episodes;
        const watched =
          updates.watchedEps !== undefined
            ? Math.min(eps, Math.max(0, updates.watchedEps))
            : Math.min(eps, s.watchedEps || 0);

        return {
          ...s,
          ...updates,
          episodes: eps,
          watchedEps: watched,
        };
      })
    );
  };

  const handleRemoveSeason = (seasonId: string) => {
    if (seasons.length <= 1) {
      onShowToast?.('⚠️ لا يمكن حذف الموسم الوحيد للعمل.');
      return;
    }
    setSeasons(prev => prev.filter(s => s.id !== seasonId));
    onShowToast?.('🗑️ تم حذف الموسم بنجاح.');
  };

  const handleDeduplicate = () => {
    const cleaned = deduplicateSeasonsList(seasons, known);
    setSeasons(cleaned);
    onShowToast?.('✨ تم دمج وإزالة أي مواسم مكررة بنجاح!');
  };

  const handleAddNewSeason = () => {
    const nextNum = seasons.length + 1;
    const defaultTitle = known && known[nextNum - 1] ? known[nextNum - 1].title : `الموسم ${nextNum}`;
    const defaultEps = known && known[nextNum - 1] ? known[nextNum - 1].episodes : 12;
    const newS: AnimeSeason = {
      id: `season_${anime.id}_${Date.now()}_${nextNum}`,
      title: defaultTitle,
      episodes: defaultEps,
      watchedEps: 0,
      airingStatus: 'FINISHED',
      format: 'TV',
    };
    setSeasons(prev => [...prev, newS]);
  };

  const handleSaveAndCommit = () => {
    const cleanSeasons = deduplicateSeasonsList(seasons, known);
    const totalEps = cleanSeasons.reduce((acc, s) => acc + (s.episodes || 0), 0);
    const totalWatched = cleanSeasons.reduce((acc, s) => acc + (s.watchedEps || 0), 0);
    const isDone = totalWatched >= totalEps && totalEps > 0;

    const updatedItem: AnimeItem = {
      ...anime,
      seasons: cleanSeasons,
      episodes: totalEps,
      watchedEps: totalWatched,
      status: isDone ? 'done' : totalWatched > 0 ? 'watching' : anime.status,
    };

    onSave(updatedItem);
    onShowToast?.(`✅ تم حفظ تصحيحات مواسم "${anime.name}" بنجاح!`);
    onClose();
  };

  const totalCalculatedEps = seasons.reduce((acc, s) => acc + (s.episodes || 0), 0);
  const totalCalculatedWatched = seasons.reduce((acc, s) => acc + (s.watchedEps || 0), 0);
  const isFirstSeasonInflated = seasons.length > 1 && seasons[0].episodes >= totalCalculatedEps * 0.8;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md overflow-y-auto animate-fade-in">
      <div
        className="relative w-full max-w-3xl bg-slate-900 border border-purple-500/30 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] text-slate-100"
        onClick={e => e.stopPropagation()}
      >
        {/* ترويسة النافذة */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-purple-900/30 bg-gradient-to-r from-slate-900 via-purple-950/40 to-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-600/30 border border-purple-500/40 flex items-center justify-center text-purple-300">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-100 flex items-center gap-2">
                <span>نموذج التصحيح الذكي للمواسم</span>
                <span className="text-xs bg-purple-500/20 text-purple-300 px-2 py-0.5 rounded-full font-mono">
                  {seasons.length} مواسم
                </span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {anime.name} ({anime.nameEn}) • تصحيح دقيق للحلقات والتسميات الرسمية
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-100 bg-slate-800/60 hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* محتوى النافذة */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
          {/* تنبيه إذا وُجد أن الموسم الأول قد يكون مجموع كل المواسم */}
          {isFirstSeasonInflated && (
            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 flex items-start gap-3 text-xs text-amber-200">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">تنبيه احتمالية خطأ في حصر الحلقات:</div>
                <div className="text-amber-300/90 mt-0.5">
                  حلقات الموسم الأول ({seasons[0].episodes} حلقة) قد تمثل مجموع السلسلة كاملة بدلاً من حلقاته المستقلة.
                  يمكنك تصحيحها يدوياً أدناه أو الضغط على &quot;تطبيق التوزيع الرسمي&quot;.
                </div>
              </div>
            </div>
          )}

          {/* شريط الإجراءات الذكية العلوية */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-400" />
              <span className="text-xs font-semibold text-slate-300">
                الإجمالي المحسوب: {totalCalculatedWatched} / {totalCalculatedEps} حلقة
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {known && (
                <button
                  type="button"
                  onClick={handleApplyOfficialBreakdown}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-semibold transition-all shadow-md shadow-purple-600/30 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>تطبيق التسميات والحلقات المعتمدة فوراً</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleDeduplicate}
                title="إزالة أي مواسم مكررة ودمجها بذكاء"
                className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>منع التكرار ودمج المكررات</span>
              </button>
            </div>
          </div>

          {/* قائمة المواسم القابلة للتعديل والتصحيح */}
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-400 flex items-center justify-between">
              <span>تفصيل مواسم العمل (عدّل التسمية أو عدد الحلقات مباشرة):</span>
              <button
                type="button"
                onClick={handleAddNewSeason}
                className="flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة موسم جديد</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {seasons.map((season, idx) => {
                const isGeneric = isGenericSeasonTitle(season.title);
                return (
                  <div
                    key={season.id || `idx-${idx}`}
                    className="p-3 bg-slate-950/80 border border-slate-800/80 rounded-xl space-y-2.5 hover:border-slate-700 transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      {/* حقل تسمية الموسم */}
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>اسم الموسم {idx + 1}:</span>
                          {isGeneric && (
                            <span className="text-[10px] text-amber-400/90 bg-amber-500/10 px-1.5 py-0.5 rounded">
                              رقم مجرد — يُفضل وضع التسمية الرسمية
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          value={season.title}
                          onChange={e => handleUpdateSeason(season.id, { title: e.target.value })}
                          placeholder={`الموسم ${idx + 1} أو اسم الآرك...`}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-purple-500 font-medium"
                        />
                      </div>

                      {/* حقول الحلقات */}
                      <div className="flex items-center gap-2 self-end sm:self-auto">
                        <div className="space-y-1">
                          <span className="text-[10px] text-slate-400 block">المشاهدة:</span>
                          <input
                            type="number"
                            min="0"
                            max={season.episodes}
                            value={season.watchedEps || 0}
                            onChange={e =>
                              handleUpdateSeason(season.id, {
                                watchedEps: parseInt(e.target.value, 10) || 0,
                              })
                            }
                            className="w-16 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-100 text-center font-mono focus:outline-none focus:border-purple-500"
                          />
                        </div>

                        <span className="text-slate-500 pt-5">/</span>

                        <div className="space-y-1">
                          <span className="text-[10px] text-slate-400 block">إجمالي الحلقات:</span>
                          <input
                            type="number"
                            min="1"
                            value={season.episodes}
                            onChange={e =>
                              handleUpdateSeason(season.id, {
                                episodes: parseInt(e.target.value, 10) || 1,
                              })
                            }
                            className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-sky-400 font-bold text-center font-mono focus:outline-none focus:border-purple-500"
                          />
                        </div>

                        {seasons.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSeason(season.id)}
                            title="حذف هذا الموسم (إذا كان مكرراً)"
                            className="p-2 text-rose-400 hover:text-rose-200 hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer mt-4"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* أزرار الإجراءات السفلية */}
        <div className="p-4 sm:p-5 border-t border-purple-900/30 bg-slate-950/80 flex items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            سيتم تحديث إجمالي حلقات العمل وتقدم المشاهدة تلقائياً في السجل
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium transition-colors cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={handleSaveAndCommit}
              className="flex items-center gap-1.5 px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs sm:text-sm font-semibold transition-all shadow-lg shadow-purple-600/30 cursor-pointer active:scale-95"
            >
              <Check className="w-4 h-4" />
              <span>حفظ وتطبيق التصحيحات</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
