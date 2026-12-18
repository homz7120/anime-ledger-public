import React, { useMemo, useState } from 'react';
import { AnimeItem, AnimeCategory } from '../types';
import { CATEGORY_COLORS } from '../data/constants';
import {
  GeminiAnalysisGoal,
  GEMINI_GOAL_CONFIGS,
  generateGeminiPrompt,
  generateGeminiJson,
  generateGeminiMarkdownTable,
  copyGeminiPromptToClipboard,
  downloadTextFile,
  downloadGeminiJsonFile,
} from '../utils/geminiExport';
import {
  Sparkles,
  X,
  Copy,
  Check,
  ExternalLink,
  Download,
  Code,
  FileText,
  Table,
  SlidersHorizontal,
  Bot,
  Layers,
  ArrowUpRight,
  Eye,
  Info,
} from 'lucide-react';

interface GeminiTransferModalProps {
  isOpen: boolean;
  onClose: () => void;
  animeList: AnimeItem[];
  onShowToast?: (msg: string) => void;
}

type ExportFormat = 'prompt' | 'json' | 'table';

export const GeminiTransferModal: React.FC<GeminiTransferModalProps> = ({
  isOpen,
  onClose,
  animeList,
  onShowToast,
}) => {
  const [goal, setGoal] = useState<GeminiAnalysisGoal>('recommendations');
  const [customPrompt, setCustomPrompt] = useState('');
  const [includeSeasons, setIncludeSeasons] = useState(true);
  const [includeUnwatched, setIncludeUnwatched] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [format, setFormat] = useState<ExportFormat>('prompt');
  const [copied, setCopied] = useState(false);
  const [showPreview, setShowPreview] = useState(true);

  const [autoCloseOnCopy, setAutoCloseOnCopy] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('gemini_auto_close_on_copy');
      return stored !== null ? stored === 'true' : true;
    } catch {
      return true;
    }
  });

  const toggleAutoClose = (checked: boolean) => {
    setAutoCloseOnCopy(checked);
    try {
      localStorage.setItem('gemini_auto_close_on_copy', String(checked));
    } catch {
      /* ignore */
    }
  };

  // Generate output dynamically
  const generatedContent = useMemo(() => {
    const opts = {
      goal,
      customInstruction: customPrompt,
      includeSeasonsBreakdown: includeSeasons,
      includeUnwatched,
      filterCategory: selectedCategory,
    };

    if (format === 'json') {
      return generateGeminiJson(animeList, opts);
    }
    if (format === 'table') {
      return generateGeminiMarkdownTable(animeList, opts);
    }
    return generateGeminiPrompt(animeList, opts);
  }, [animeList, goal, customPrompt, includeSeasons, includeUnwatched, selectedCategory, format]);

  if (!isOpen) return null;

  const handleCopy = async (options?: { forceClose?: boolean }) => {
    const success = await copyGeminiPromptToClipboard(generatedContent);
    if (success) {
      setCopied(true);
      const shouldClose = options?.forceClose ?? autoCloseOnCopy;
      if (shouldClose) {
        onShowToast?.('✨ تم نسخ بيانات السجل لـ Gemini وإغلاق النافذة!');
        setTimeout(() => {
          onClose();
        }, 350);
      } else {
        onShowToast?.('✨ تم نسخ بيانات السجل المهيأة لـ Gemini إلى الحافظة!');
        setTimeout(() => setCopied(false), 3000);
      }
    }
  };

  const handleCopyAndLaunchGemini = async () => {
    const success = await copyGeminiPromptToClipboard(generatedContent);
    if (success) {
      setCopied(true);
      const geminiUrl = 'https://gemini.google.com';
      window.open(geminiUrl, '_blank', 'noopener,noreferrer');
      if (autoCloseOnCopy) {
        onShowToast?.('🚀 فُتح موقع Gemini وتم نسخ البيانات وإغلاق النافذة!');
        setTimeout(() => {
          onClose();
        }, 350);
      } else {
        onShowToast?.('🚀 فُتح موقع Gemini! الصق النص المنسوخ (Ctrl+V) في حقل المحادثة.');
        setTimeout(() => setCopied(false), 3000);
      }
    }
  };

  const handleDownload = () => {
    if (format === 'json') {
      downloadGeminiJsonFile(animeList, {
        goal,
        customInstruction: customPrompt,
        includeSeasonsBreakdown: includeSeasons,
        includeUnwatched,
        filterCategory: selectedCategory,
      });
      onShowToast?.('📥 تم تنزيل ملف anime_ledger_gemini.json بنجاح!');
    } else {
      const ext = format === 'table' ? 'md' : 'txt';
      const filename = `anime_ledger_gemini_${goal}.${ext}`;
      downloadTextFile(generatedContent, filename);
      onShowToast?.(`📥 تم تنزيل الملف ${filename} بنجاح!`);
    }
  };

  const totalSelectedItems = animeList.filter(a => {
    if (selectedCategory !== 'all' && a.category !== selectedCategory) return false;
    if (!includeUnwatched && (a.status === 'watchlater' || a.status === 'upcoming')) return false;
    return true;
  }).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md overflow-y-auto animate-fade-in">
      <div
        className="relative w-full max-w-4xl bg-slate-900 border border-purple-500/30 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] text-slate-100"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-purple-900/30 bg-gradient-to-r from-slate-900 via-purple-950/40 to-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-sky-500 flex items-center justify-center shadow-lg shadow-purple-600/30 text-white">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-slate-100 flex items-center gap-1.5">
                  <span>مركز نقل وتحليل البيانات لـ Gemini AI</span>
                  <span className="text-xs bg-purple-500/20 text-purple-300 border border-purple-500/30 px-2 py-0.5 rounded-full font-mono">
                    2026 Enhanced
                  </span>
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                تصدير وتجهيز سياق كامل لمصفوفة سجل أعمالك ومواسمها بدقة متناهية ليحللها Gemini
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-100 bg-slate-800/60 hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 divide-y divide-slate-800/70">
          {/* 1) اختيار الهدف التحليلي الذكي */}
          <div className="space-y-3">
            <label className="text-xs font-semibold text-purple-300 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-400" />
              <span>1. اختر الهدف التحليلي والمهمة المطلوبة من Gemini:</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {(Object.keys(GEMINI_GOAL_CONFIGS) as GeminiAnalysisGoal[]).map(gKey => {
                const conf = GEMINI_GOAL_CONFIGS[gKey];
                const isActive = goal === gKey;
                return (
                  <button
                    key={gKey}
                    type="button"
                    onClick={() => setGoal(gKey)}
                    className={`p-3 rounded-xl border text-right transition-all cursor-pointer flex flex-col justify-between ${
                      isActive
                        ? 'bg-purple-950/60 border-purple-500 text-purple-100 shadow-md shadow-purple-900/20 ring-1 ring-purple-500/50'
                        : 'bg-slate-950/50 border-slate-800/80 text-slate-300 hover:bg-slate-800/50 hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-base">{conf.icon}</span>
                        {isActive && <Check className="w-3.5 h-3.5 text-purple-400" />}
                      </div>
                      <div className="text-xs font-bold">{conf.label}</div>
                      <div className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                        {conf.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* حقل الأمر المخصص إذا تم اختيار "أمر مخصص" */}
            {goal === 'custom' && (
              <div className="mt-2 space-y-1.5 animate-fade-in">
                <label className="text-[11px] text-slate-400 font-medium">
                  اكتب سؤالك أو تحليلك المخصص لـ Gemini:
                </label>
                <textarea
                  value={customPrompt}
                  onChange={e => setCustomPrompt(e.target.value)}
                  placeholder="مثال: قارن بين أنميات الغموض في قائمتي واقترح عملاً غير مألوف يتفوق عليها في الحبكة، أو رتّب أولويات المشاهدة للأسبوع القادم..."
                  rows={2}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-purple-500 transition-colors"
                />
              </div>
            )}
          </div>

          {/* 2) خيارات الفلترة والتخصيص الدقيق */}
          <div className="pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-sky-400" />
                <span>2. تخصيص البيانات المنقولة ({totalSelectedItems} عمل مشمول):</span>
              </label>

              {/* اختيار صيغة التصدير */}
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                <button
                  type="button"
                  onClick={() => setFormat('prompt')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    format === 'prompt' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Prompt جاهز</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormat('json')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    format === 'json' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Code className="w-3.5 h-3.5" />
                  <span>JSON مهيكل</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormat('table')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    format === 'table' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Table className="w-3.5 h-3.5" />
                  <span>جدول Markdown</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* تصنيف محدد */}
              <div className="space-y-1">
                <span className="text-[11px] text-slate-400">تصفية حسب التصنيف:</span>
                <select
                  value={selectedCategory}
                  onChange={e => setSelectedCategory(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-purple-500"
                >
                  <option value="all">كافة التصنيفات (شامل السجل)</option>
                  {(Object.keys(CATEGORY_COLORS) as AnimeCategory[]).map(cat => (
                    <option key={cat} value={cat}>
                      {CATEGORY_COLORS[cat].label}
                    </option>
                  ))}
                </select>
              </div>

              {/* تضمين تفاصيل المواسم */}
              <label className="flex items-center gap-2.5 p-2 bg-slate-950/60 border border-slate-800/80 rounded-lg cursor-pointer hover:bg-slate-800/40 text-xs">
                <input
                  type="checkbox"
                  checked={includeSeasons}
                  onChange={e => setIncludeSeasons(e.target.checked)}
                  className="rounded text-purple-600 focus:ring-purple-500 bg-slate-900 border-slate-700"
                />
                <div className="min-w-0">
                  <div className="font-medium text-slate-200">تضمين تفكيك كل المواسم</div>
                  <div className="text-[10px] text-slate-400">الموسم الأول + الأجزاء اللاحقة بدقة</div>
                </div>
              </label>

              {/* تضمين قائمة المشاهدة لاحقاً */}
              <label className="flex items-center gap-2.5 p-2 bg-slate-950/60 border border-slate-800/80 rounded-lg cursor-pointer hover:bg-slate-800/40 text-xs">
                <input
                  type="checkbox"
                  checked={includeUnwatched}
                  onChange={e => setIncludeUnwatched(e.target.checked)}
                  className="rounded text-purple-600 focus:ring-purple-500 bg-slate-900 border-slate-700"
                />
                <div className="min-w-0">
                  <div className="font-medium text-slate-200">تضمين المؤجل والمقبل</div>
                  <div className="text-[10px] text-slate-400">قائمة المشاهدة لاحقاً والترقب</div>
                </div>
              </label>
            </div>
          </div>

          {/* 3) معاينة المحتوى المنقول لـ Gemini */}
          <div className="pt-4 space-y-2">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowPreview(!showPreview)}
                className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showPreview ? 'إخفاء المعاينة الحية' : 'إظهار المعاينة الحية'}</span>
                <span className="text-[10px] text-slate-500 font-mono">
                  ({generatedContent.length.toLocaleString('ar-EG')} حرف)
                </span>
              </button>

              <div className="text-[11px] text-slate-400 flex items-center gap-1">
                <Info className="w-3.5 h-3.5 text-sky-400" />
                <span>جاهز ومطابق لسياق Gemini 1.5 & 2.0 & 2.5</span>
              </div>
            </div>

            {showPreview && (
              <div className="relative bg-slate-950 border border-slate-800 rounded-xl overflow-hidden shadow-inner">
                <pre
                  dir="ltr"
                  className="p-3 text-[11px] font-mono text-slate-300 max-h-48 overflow-y-auto whitespace-pre-wrap select-all leading-relaxed"
                >
                  {generatedContent}
                </pre>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer / Action Toolbar */}
        <div className="p-4 sm:p-5 border-t border-purple-900/30 bg-slate-950/80 flex flex-col md:flex-row items-center justify-between gap-3">
          {/* خيار إغلاق النافذة عند النسخ */}
          <div className="flex items-center gap-3 w-full md:w-auto justify-between md:justify-start">
            <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300 hover:text-white select-none transition-colors py-1">
              <input
                type="checkbox"
                checked={autoCloseOnCopy}
                onChange={e => toggleAutoClose(e.target.checked)}
                className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-purple-600 focus:ring-purple-500 cursor-pointer"
              />
              <span className="flex items-center gap-1.5 font-medium">
                <span>إغلاق النافذة تلقائياً عند النسخ</span>
                <span className="text-[10px] text-purple-400 bg-purple-950/80 border border-purple-800/40 px-1.5 py-0.5 rounded">
                  تلقائي
                </span>
              </span>
            </label>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto justify-end flex-wrap">
            {/* زر التنزيل */}
            <button
              type="button"
              onClick={handleDownload}
              title="تنزيل كملف للحفظ أوفلاين"
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-medium transition-all active:scale-95 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تنزيل الملف</span>
            </button>

            {/* زر النسخ العادي */}
            <button
              type="button"
              onClick={() => handleCopy({ forceClose: false })}
              title="نسخ البيانات مع إبقاء النافذة مفتوحة"
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-xl text-xs font-medium transition-all active:scale-95 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
              <span>نسخ فقط</span>
            </button>

            {/* زر نسخ وإغلاق النافذة بنقرة واحدة */}
            <button
              type="button"
              onClick={() => handleCopy({ forceClose: true })}
              title="نسخ البيانات وإغلاق النافذة فوراً"
              className="flex items-center gap-1.5 px-3.5 py-2 bg-purple-900/40 hover:bg-purple-800/60 text-purple-200 border border-purple-500/50 rounded-xl text-xs font-medium transition-all active:scale-95 cursor-pointer shadow-sm"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Check className="w-4 h-4 text-purple-400" />}
              <span>نسخ وإغلاق النافذة</span>
            </button>

            {/* الزر الرئيسي الأقوى: نسخ وفتح Gemini فوراً */}
            <button
              type="button"
              onClick={handleCopyAndLaunchGemini}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-purple-600 via-indigo-600 to-sky-600 hover:from-purple-500 hover:to-sky-500 text-white rounded-xl text-xs sm:text-sm font-semibold transition-all shadow-lg shadow-purple-600/30 active:scale-95 cursor-pointer"
            >
              <ArrowUpRight className="w-4 h-4" />
              <span>نسخ وفتح Gemini فوراً 🚀</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
