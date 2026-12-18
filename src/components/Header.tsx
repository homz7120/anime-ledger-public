import React from 'react';
import { AnimeItem } from '../types';
import { Sparkles, RefreshCw, Plus, Download } from 'lucide-react';
import type { GoogleAuthState } from '../hooks/useGoogleAuth';
import { GoogleAccountButton } from './GoogleAccountButton';

interface HeaderProps {
  animeList: AnimeItem[];
  onOpenAddModal: () => void;
  onResetData: () => void;
  googleAuth?: GoogleAuthState;
}

export const Header: React.FC<HeaderProps> = ({ animeList, onOpenAddModal, onResetData, googleAuth }) => {
  const total = animeList.length;
  const done = animeList.filter(a => a.status === 'done').length;
  const watching = animeList.filter(a => a.status === 'watching').length;
  const paused = animeList.filter(a => a.status === 'paused' || a.status === 'partial').length;
  const later = animeList.filter(a => a.status === 'watchlater').length;
  const upcoming = animeList.filter(a => a.status === 'upcoming').length;

  const activeTotal = total - later;
  const percent = activeTotal > 0 ? Math.round((done / activeTotal) * 100) : 0;
  const currentDateStr = new Date().toLocaleDateString('ar-SA', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  return (
    <header className="sticky top-0 z-40 bg-slate-950/85 backdrop-blur-md border-b border-purple-900/30 px-4 sm:px-8 py-6 transition-all">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-slate-500 text-xs font-mono tracking-widest uppercase mb-1">
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              <span>THE ULTIMATE MASTER LEDGER — V15</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100 flex items-center gap-3">
              السجل الشامل للأنميات
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              مُحدّث بمواسم وأفلام 2026 • {currentDateStr}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start md:self-center">
            {googleAuth && <GoogleAccountButton auth={googleAuth} />}
            <button
              onClick={() => {
                import('../utils/exportHtml').then(m => m.exportOfflineHTML(animeList));
              }}
              title="تحميل كود وقاعدة بيانات السجل كملف HTML أوفلاين"
              className="flex items-center gap-1.5 px-3 py-2 bg-gradient-to-r from-purple-900/60 to-indigo-900/60 hover:from-purple-800/80 hover:to-indigo-800/80 text-purple-200 border border-purple-500/40 rounded-lg text-xs sm:text-sm font-medium transition-all shadow-md active:scale-95 cursor-pointer"
            >
              <Download className="w-4 h-4 text-purple-300" />
              <span className="hidden sm:inline">تحميل السجل (Offline)</span>
              <span className="sm:hidden">تحميل</span>
            </button>
            <button
              onClick={onOpenAddModal}
              className="flex items-center gap-1.5 px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs sm:text-sm font-medium transition-all shadow-lg shadow-purple-600/20 active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة أنمي جديد</span>
            </button>
            <button
              onClick={() => {
                if (window.confirm("هل أنت تأكد من استعادة البيانات الأولية الأساسية؟")) {
                  onResetData();
                }
              }}
              title="استعادة السجل الأولي"
              className="p-2 text-slate-400 hover:text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs transition-all active:scale-95 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Global Progress Bar */}
        <div className="mt-6">
          <div className="flex justify-between items-center text-xs sm:text-sm mb-1.5 font-medium">
            <span className="text-slate-300">نسبة الإكمال العامة للحركات والمواسم</span>
            <span className="text-emerald-400 font-mono font-bold text-sm sm:text-base">{percent}%</span>
          </div>
          <div className="h-2.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800/80 p-0.5">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-700 ease-out shadow-sm shadow-emerald-500/50"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        {/* Statistics Grid */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 sm:gap-3 mt-5">
          <div className="bg-slate-900/70 border border-purple-900/20 rounded-xl p-2.5 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono text-slate-100">{total}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">الإجمالي</div>
          </div>
          <div className="bg-slate-900/70 border border-emerald-900/20 rounded-xl p-2.5 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono text-emerald-400">{done}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">مكتمل</div>
          </div>
          <div className="bg-slate-900/70 border border-amber-900/20 rounded-xl p-2.5 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono text-amber-400">{watching}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">يتابع</div>
          </div>
          <div className="bg-slate-900/70 border border-rose-900/20 rounded-xl p-2.5 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono text-rose-400">{paused}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">متوقف</div>
          </div>
          <div className="bg-slate-900/70 border border-orange-900/20 rounded-xl p-2.5 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono text-orange-400">{later}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">لاحقاً</div>
          </div>
          <div className="bg-slate-900/70 border border-blue-900/20 rounded-xl p-2.5 text-center">
            <div className="text-lg sm:text-xl font-bold font-mono text-blue-400">{upcoming}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">قادماً</div>
          </div>
        </div>
      </div>
    </header>
  );
};
