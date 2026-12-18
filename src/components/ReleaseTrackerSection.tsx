import React, { useMemo, useState } from 'react';
import { AnimeItem } from '../types';
import { formatArabicDate, describeSeasonInfo } from '../lib/seasons';
import { Bell, BellRing, CalendarDays, CheckCircle2, Clock3, ExternalLink, Hammer, Radio } from 'lucide-react';

type TrackerKind = 'all' | 'airing' | 'upcoming' | 'announced' | 'finished';

interface Props {
  animeList: AnimeItem[];
  notificationsEnabled: boolean;
  notificationsSupported: boolean;
  onEnableNotifications: () => void;
}

const STATUS: Record<Exclude<TrackerKind, 'all'>, { label: string; color: string; icon: React.ReactNode }> = {
  airing: { label: 'يُعرض الآن', color: '#34d399', icon: <Radio className="w-3.5 h-3.5" /> },
  upcoming: { label: 'له موعد', color: '#38bdf8', icon: <CalendarDays className="w-3.5 h-3.5" /> },
  announced: { label: 'قيد الإنتاج', color: '#c4b5fd', icon: <Hammer className="w-3.5 h-3.5" /> },
  finished: { label: 'مكتمل / لا جديد موثّق', color: '#94a3b8', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
};

function trackerKind(anime: AnimeItem): Exclude<TrackerKind, 'all'> {
  const kind = anime.seasonInfo?.kind;
  if (kind === 'airing' || kind === 'upcoming' || kind === 'announced') return kind;
  // حسب قاعدة المستخدم: أي حالة لا تحمل إصداراً حالياً أو مستقبلياً أو قيد الإنتاج تُعرض كمكتملة.
  return 'finished';
}

function dateLabel(anime: AnimeItem): string {
  const info = anime.seasonInfo;
  if (!info) return 'لم يُعثر على إصدار جديد في آخر بيانات السجل';
  if (info.kind === 'airing' && info.nextAiringAt) {
    const date = new Date(info.nextAiringAt * 1000);
    const when = date.toLocaleString('ar-AE', { dateStyle: 'medium', timeStyle: 'short' });
    return info.nextEpisode ? `الحلقة ${info.nextEpisode} · ${when}` : when;
  }
  if (info.kind === 'upcoming' && info.date) return formatArabicDate(info.date) || info.date;
  if (info.kind === 'announced' && info.date) return `متوقع ${info.date}`;
  return describeSeasonInfo(info);
}

export const ReleaseTrackerSection: React.FC<Props> = ({
  animeList,
  notificationsEnabled,
  notificationsSupported,
  onEnableNotifications,
}) => {
  const [tab, setTab] = useState<TrackerKind>('all');
  const tracked = useMemo(
    () => animeList
      .filter(a => a.status !== 'watchlater' && a.status !== 'upcoming' && a.category !== 'watchlater' && a.category !== 'secret')
      .map(anime => ({ anime, kind: trackerKind(anime) }))
      .sort((a, b) => {
        const order: Record<Exclude<TrackerKind, 'all'>, number> = { airing: 0, upcoming: 1, announced: 2, finished: 3 };
        const dA = a.anime.seasonInfo?.nextAiringAt || (a.anime.seasonInfo?.date ? Date.parse(a.anime.seasonInfo.date) / 1000 : 0);
        const dB = b.anime.seasonInfo?.nextAiringAt || (b.anime.seasonInfo?.date ? Date.parse(b.anime.seasonInfo.date) / 1000 : 0);
        return order[a.kind] - order[b.kind] || (dA || Number.MAX_SAFE_INTEGER) - (dB || Number.MAX_SAFE_INTEGER);
      }),
    [animeList],
  );
  const counts = useMemo(() => {
    const values = { airing: 0, upcoming: 0, announced: 0, finished: 0 };
    tracked.forEach(item => { values[item.kind] += 1; });
    return values;
  }, [tracked]);
  const visible = tab === 'all' ? tracked : tracked.filter(item => item.kind === tab);
  const schedule = useMemo(
    () => tracked
      .filter(({ anime }) => anime.seasonInfo?.kind === 'airing' && anime.seasonInfo.nextAiringAt)
      .sort((a, b) => (a.anime.seasonInfo?.nextAiringAt || 0) - (b.anime.seasonInfo?.nextAiringAt || 0))
      .slice(0, 8),
    [tracked],
  );
  const tabs: Array<{ id: TrackerKind; label: string; count?: number }> = [
    { id: 'all', label: 'الكل' },
    { id: 'airing', label: 'يُعرض الآن', count: counts.airing },
    { id: 'upcoming', label: 'له موعد', count: counts.upcoming },
    { id: 'announced', label: 'قيد الإنتاج', count: counts.announced },
    { id: 'finished', label: 'مكتمل', count: counts.finished },
  ];

  return (
    <section className="px-4 sm:px-8 pb-6 max-w-7xl mx-auto">
      <div className="rounded-2xl border border-sky-500/20 bg-slate-900/55 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-sky-300">
              <CalendarDays className="h-5 w-5" /> قائمتي لمتابعة الإصدارات
            </h2>
            <p className="mt-1 text-[11px] text-slate-400">
              تتبع الأعمال التي بدأت متابعتها. يعتمد التصنيف على آخر فحص لـ AniList؛ وما عدا العرض الحالي أو الموعد القادم أو الإنتاج يظهر كمكتمل / لا جديد موثّق.
            </p>
          </div>
          <button
            onClick={onEnableNotifications}
            disabled={!notificationsSupported}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-sky-500/30 bg-sky-950/40 px-3 py-2 text-xs font-medium text-sky-200 hover:bg-sky-900/60 disabled:cursor-not-allowed disabled:opacity-50"
            title={!notificationsSupported ? 'هذا المتصفح لا يدعم إشعارات سطح المكتب' : undefined}
          >
            {notificationsEnabled ? <BellRing className="h-4 w-4 text-emerald-300" /> : <Bell className="h-4 w-4" />}
            {notificationsEnabled ? 'التنبيهات مفعّلة' : 'تفعيل تنبيهات الحلقات'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(['airing', 'upcoming', 'announced', 'finished'] as const).map(key => (
            <div key={key} className="rounded-xl border border-slate-800 bg-slate-950/55 p-3">
              <div className="flex items-center gap-2 text-xs" style={{ color: STATUS[key].color }}>
                {STATUS[key].icon}<span>{STATUS[key].label}</span>
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-100">{counts[key].toLocaleString('ar-EG')}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {tabs.map(item => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-[11px] transition ${tab === item.id ? 'bg-sky-600 text-white' : 'border border-slate-800 bg-slate-950/50 text-slate-400 hover:text-slate-100'}`}
            >
              {item.label}{item.count !== undefined ? ` · ${item.count}` : ''}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">
            لا توجد أعمال في هذا التصنيف بعد. انقل عملاً من «المشاهدة لاحقاً / قادم» إلى حالة متابعة لإضافته إلى القائمة.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {visible.map(({ anime, kind }) => (
              <article key={anime.id} className="flex min-w-0 gap-3 rounded-xl border border-slate-800 bg-slate-950/45 p-3">
                {anime.imageUrl ? <img src={anime.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-16 w-12 shrink-0 rounded-md object-cover" /> : null}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="truncate text-xs text-slate-100">{anime.name}</strong>
                    <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px]" style={{ color: STATUS[kind].color, borderColor: `${STATUS[kind].color}55`, backgroundColor: `${STATUS[kind].color}10` }}>
                      {STATUS[kind].icon}{STATUS[kind].label}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-[10px] text-slate-500">{anime.nameEn}</div>
                  <div className="mt-1 flex items-start gap-1.5 text-[11px] text-slate-300">
                    {kind === 'airing' || kind === 'upcoming' ? <Clock3 className="mt-0.5 h-3 w-3 shrink-0 text-sky-300" /> : null}
                    <span>{dateLabel(anime)}</span>
                  </div>
                  {anime.seasonInfo?.siteUrl && (
                    <a href={anime.seasonInfo.siteUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[10px] text-sky-400 hover:text-sky-300">
                      مصدر حالة الإصدار <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}

        <div className="border-t border-slate-800 pt-3">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Bell className="h-4 w-4 text-amber-300" /> مواعيد الحلقات والتنبيهات
          </div>
          {schedule.length === 0 ? (
            <p className="text-[11px] text-slate-500">لا توجد مواعيد حلقات قادمة مؤكدة في البيانات الحالية. نفّذ «فحص كل الأعمال الآن» لتحديث الجدول.</p>
          ) : (
            <div className="space-y-1.5">
              {schedule.map(({ anime }) => (
                <div key={anime.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950/60 px-3 py-2 text-[11px]">
                  <span className="min-w-0 truncate text-slate-200">{anime.name} · الحلقة {anime.seasonInfo?.nextEpisode ?? 'القادمة'}</span>
                  <span className="text-sky-300">{dateLabel(anime)}</span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-2 text-[10px] text-slate-500">
            تعمل إشعارات المتصفح عندما تكون الصفحة مفتوحة؛ التنبيهات المستمرة بعد إغلاق التطبيق تحتاج إلى خدمة دفع وخادم مجدول. الروابط الزمنية مصدرها AniList وقد تتغير من الاستوديو.
          </p>
        </div>
      </div>
    </section>
  );
};
