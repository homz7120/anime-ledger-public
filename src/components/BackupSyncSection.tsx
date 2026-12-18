import React, { useRef, useState } from 'react';
import { AnimeItem, AnimeCategory, AnimeStatus } from '../types';
import { Download, FileUp, Cloud, ShieldCheck, CheckCircle2, Loader2 } from 'lucide-react';
import type { SyncStatus } from '../hooks/useAnimeLedger';

interface Props {
  animeList: AnimeItem[];
  onImport: (items: AnimeItem[]) => number;
  syncStatus?: SyncStatus;
  lastSyncedAt?: string | null;
}

import { CATEGORY_COLORS } from '../data/constants';

const STATUSES: AnimeStatus[] = ['done', 'watching', 'paused', 'partial', 'upcoming', 'watchlater'];
const CATEGORIES: AnimeCategory[] = Object.keys(CATEGORY_COLORS) as AnimeCategory[];

function validateBackup(parsed: unknown): AnimeItem[] {
  const root = parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null;
  const items = Array.isArray(parsed) ? parsed : root && Array.isArray(root.animeList) ? root.animeList : null;
  if (!items) throw new Error('الملف لا يحتوي على قائمة animeList صالحة.');
  if (items.length > 5000) throw new Error('الملف كبير بشكل غير متوقع (الحد 5000 عمل).');

  const valid = items.filter((raw): raw is AnimeItem => {
    if (!raw || typeof raw !== 'object') return false;
    const item = raw as Partial<AnimeItem>;
    return typeof item.name === 'string' &&
      item.name.trim().length > 0 &&
      typeof item.nameEn === 'string' &&
      STATUSES.includes(item.status as AnimeStatus) &&
      CATEGORIES.includes(item.category as AnimeCategory);
  });
  if (items.length > 0 && valid.length === 0) throw new Error('لم أعثر على عناصر صالحة. تحقق من أن الملف صادر من Anime Dashboard.');
  return valid.map(item => {
    const episodes = Math.min(10000, Math.max(0, Math.trunc(Number(item.episodes) || 0)));
    const rawWatched = Math.min(10000, Math.max(0, Math.trunc(Number(item.watchedEps) || 0)));
    const watchedEps = episodes > 0 ? Math.min(episodes, rawWatched) : rawWatched;
    return {
      ...item,
      id: Math.max(1, Math.trunc(Number(item.id) || 1)),
      name: item.name.slice(0, 300),
      nameEn: item.nameEn.slice(0, 300),
      episodes,
      watchedEps,
      synopsis: typeof item.synopsis === 'string' ? item.synopsis.slice(0, 5000) : '',
    };
  });
}

export const BackupSyncSection: React.FC<Props> = ({ animeList, onImport, syncStatus = 'idle', lastSyncedAt }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const exportBackup = () => {
    const backup = {
      app: 'anime-dashboard',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      animeList,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `anime-dashboard-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('تم تنزيل نسخة JSON. انقلها يدوياً إلى جهازك الآخر ثم استوردها هناك.');
  };

  const importBackup = async (file?: File) => {
    if (!file) return;
    setIsImporting(true);
    setMessage(null);
    try {
      if (file.size > 15 * 1024 * 1024) throw new Error('حجم الملف أكبر من الحد المسموح (15 MB).');
      const parsed = JSON.parse(await file.text()) as unknown;
      const items = validateBackup(parsed);
      if (items.length === 0) throw new Error('النسخة الاحتياطية فارغة.');
      const count = onImport(items);
      setMessage(`اكتمل الدمج: ${count} عمل من الملف. عند تكرار العنوان، تُفضّل بيانات النسخة المستوردة.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذر قراءة النسخة الاحتياطية.');
    } finally {
      setIsImporting(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const syncLabel =
    syncStatus === 'saving'
      ? 'جاري الحفظ على الخادم...'
      : syncStatus === 'saved'
        ? `محفوظ تلقائياً على الخادم${lastSyncedAt ? ` (${new Date(lastSyncedAt).toLocaleTimeString('ar-AE', { hour: '2-digit', minute: '2-digit' })})` : ''}`
        : syncStatus === 'offline'
          ? 'حفظ محلي في المتصفح (الخادم غير متصل)'
          : 'جاري المزامنة...';

  return (
    <section className="px-4 sm:px-8 pb-6 max-w-7xl mx-auto">
      <div className="rounded-2xl border border-emerald-500/20 bg-slate-900/45 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-emerald-300"><Cloud className="h-4 w-4" /> نسخ احتياطي ومزامنة تلقائية</h2>
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                syncStatus === 'saved'
                  ? 'border border-emerald-500/30 bg-emerald-950/50 text-emerald-200'
                  : syncStatus === 'saving'
                    ? 'border border-cyan-500/30 bg-cyan-950/50 text-cyan-200'
                    : 'border border-slate-700 bg-slate-900 text-slate-400'
              }`}>
                {syncStatus === 'saving' ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />}
                {syncLabel}
              </span>
            </div>
            <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-slate-400">
              يتم حفظ تقدمك تلقائياً في المتصفح وعلى الخادم عند كل تعديل. يمكنك أيضاً تصدير JSON أو استيراده للنقل بين الأجهزة.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={exportBackup} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-600">
              <Download className="h-3.5 w-3.5" /> تصدير JSON
            </button>
            <button onClick={() => inputRef.current?.click()} disabled={isImporting} className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/60 disabled:opacity-50">
              <FileUp className="h-3.5 w-3.5" /> {isImporting ? 'جارٍ الاستيراد…' : 'استيراد / دمج'}
            </button>
            <input ref={inputRef} type="file" accept=".json,application/json" className="hidden" onChange={event => void importBackup(event.target.files?.[0])} />
          </div>
        </div>
        {message && <div role="status" className="mt-3 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px] text-slate-300">{message}</div>}
        <div className="mt-3 flex items-start gap-2 text-[10px] leading-relaxed text-slate-500">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span>الاستيراد يدمج السجلات ولا يحذف الأعمال الموجودة. عند تطابق العنوان، تفوز بيانات الملف المستورد. احتفظ بنسخة احتياطية قبل الدمج، ولا تستورد ملفات مجهولة.</span>
        </div>
      </div>
    </section>
  );
};
