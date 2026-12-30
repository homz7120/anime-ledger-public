import React, { useMemo, useState } from 'react';
import {
  AlertTriangle, Bell, BellRing, CalendarDays, CheckCircle2, ChevronDown, ChevronUp, Clock3,
  ExternalLink, Film, Hammer, Radio, RefreshCw, X, PauseCircle, ListChecks, Tv, Settings2, ShieldCheck, Zap,
} from 'lucide-react';
import { AnimeItem, AnimeSeasonProgress } from '../types';
import { STATUSES } from '../data/constants';
import { isQuickCheckTarget, SeasonCheckProgress } from '../hooks/useSeasonChecker';
import {
  describeSeasonInfo, formatArabicDate,
} from '../lib/seasons';
import { safeGet, safeSet } from '../lib/storage';
import { SeasonProgressModal } from './SeasonProgressModal';

interface Props {
  animeList: AnimeItem[];
  progress: SeasonCheckProgress;
  lastCheckedAt: string | null;
  onCheckAll: () => void;
  onCheckQuick: () => void;
  onCancel: () => void;
  notificationsEnabled: boolean;
  notificationsSupported: boolean;
  onEnableNotifications: () => void;
  onSaveSeasonProgress: (id: number, parts: AnimeSeasonProgress[]) => void;
  collapsed?: boolean;
  onToggleCollapsed?: (next: boolean) => void;
}

type TrackerTab = 'all' | 'airing' | 'upcoming' | 'announced' | 'hiatus' | 'finished';
type AuditFilter = 'issues' | 'unaudited' | 'seasons' | 'all';

const COLLAPSED_KEY = 'anime_dashboard_combined_tracking_collapsed_v1';
const TAB_ORDER: Record<Exclude<TrackerTab, 'all'>, number> = {
  airing: 0, upcoming: 1, announced: 2, hiatus: 3, finished: 4,
};
const TAB_META: Record<Exclude<TrackerTab, 'all'>, { label: string; color: string; icon: React.ReactNode }> = {
  airing: { label: 'يُعرض الآن', color: '#34d399', icon: <Radio className="h-3.5 w-3.5" /> },
  upcoming: { label: 'له موعد', color: '#38bdf8', icon: <CalendarDays className="h-3.5 w-3.5" /> },
  announced: { label: 'قيد الإنتاج', color: '#c4b5fd', icon: <Hammer className="h-3.5 w-3.5" /> },
  hiatus: { label: 'متوقف مؤقتاً', color: '#fb7185', icon: <PauseCircle className="h-3.5 w-3.5" /> },
  finished: { label: 'مكتمل / لا جديد موثّق', color: '#94a3b8', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
};

function trackerKind(anime: AnimeItem): Exclude<TrackerTab, 'all'> {
  const kind = anime.seasonInfo?.kind;
  if (kind === 'airing' || kind === 'upcoming' || kind === 'announced' || kind === 'hiatus') return kind;
  const manual = (anime.nextRelease?.type || '').toLowerCase();
  if (manual.includes('يعرض') || manual.includes('air')) return 'airing';
  if (manual.includes('قادم') || manual.includes('موعد') || manual.includes('upcoming')) return 'upcoming';
  if (manual.includes('إنتاج') || manual.includes('معلن') || manual.includes('production')) return 'announced';
  return 'finished';
}

function dateLabel(anime: AnimeItem): string {
  const info = anime.seasonInfo;
  if (!info && anime.nextRelease) return `${anime.nextRelease.type}: ${anime.nextRelease.title} · ${anime.nextRelease.date}`;
  if (!info) return 'لم يُعثر على موعد إصدار جديد موثّق.';
  if (info.kind === 'airing' && info.nextAiringAt) {
    const date = new Date(info.nextAiringAt * 1000);
    const when = date.toLocaleString('ar-AE', { dateStyle: 'medium', timeStyle: 'short' });
    return info.nextEpisode ? `الحلقة ${info.nextEpisode} · ${when}` : when;
  }
  if (info.kind === 'upcoming' && info.date) return formatArabicDate(info.date) || info.date;
  if (info.kind === 'announced' && info.date) return `موعد/سنة متوقعة: ${info.date}`;
  if (info.kind === 'hiatus') return describeSeasonInfo(info);
  return describeSeasonInfo(info);
}

function timeAgo(iso: string | null): string {
  if (!iso) return 'لم يتم الفحص بعد';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return 'وقت الفحص غير معروف';
  const mins = Math.max(0, Math.round((Date.now() - parsed) / 60000));
  if (mins < 1) return 'الآن';
  if (mins < 60) return `قبل ${mins} دقيقة`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `قبل ${hours} ساعة`;
  return `قبل ${Math.round(hours / 24)} يوم`;
}

export const MediaTrackingSection: React.FC<Props> = ({
  animeList, progress, lastCheckedAt, onCheckAll, onCheckQuick, onCancel,
  notificationsEnabled, notificationsSupported, onEnableNotifications, onSaveSeasonProgress,
  collapsed: syncedCollapsed, onToggleCollapsed,
}) => {
  const [tab, setTab] = useState<TrackerTab>('all');
  const [showAll, setShowAll] = useState(false);
  const [localCollapsed, setLocalCollapsed] = useState(() => safeGet(COLLAPSED_KEY) === 'true');
  const collapsed = typeof syncedCollapsed === 'boolean' ? syncedCollapsed : localCollapsed;
  const [showAuditPanel, setShowAuditPanel] = useState(false);
  const [auditFilter, setAuditFilter] = useState<AuditFilter>('issues');
  const [editingId, setEditingId] = useState<number | null>(null);

  const tracked = useMemo(() => animeList
    .filter(a => a.status !== 'watchlater' && a.category !== 'watchlater' && a.category !== 'secret')
    .map(anime => ({ anime, kind: trackerKind(anime) }))
    .sort((a, b) => {
      const orderA = TAB_ORDER[a.kind], orderB = TAB_ORDER[b.kind];
      if (orderA !== orderB) return orderA - orderB;
      const da = a.anime.seasonInfo?.nextAiringAt || (a.anime.seasonInfo?.date ? Date.parse(a.anime.seasonInfo.date) / 1000 : 0);
      const db = b.anime.seasonInfo?.nextAiringAt || (b.anime.seasonInfo?.date ? Date.parse(b.anime.seasonInfo.date) / 1000 : 0);
      return (da || Number.MAX_SAFE_INTEGER) - (db || Number.MAX_SAFE_INTEGER);
    }), [animeList]);

  const counts = useMemo(() => {
    const value = { airing: 0, upcoming: 0, announced: 0, hiatus: 0, finished: 0 };
    tracked.forEach(({ kind }) => { value[kind] += 1; });
    return value;
  }, [tracked]);

  const quickCheckCount = useMemo(() => animeList.filter(isQuickCheckTarget).length, [animeList]);
  const filtered = tab === 'all' ? tracked : tracked.filter(item => item.kind === tab);
  const visible = showAll ? filtered : filtered.slice(0, 8);
  const schedule = useMemo(() => tracked
    .filter(({ anime }) => anime.seasonInfo?.kind === 'airing' && anime.seasonInfo.nextAiringAt)
    .sort((a, b) => (a.anime.seasonInfo?.nextAiringAt || 0) - (b.anime.seasonInfo?.nextAiringAt || 0))
    .slice(0, 10), [tracked]);
  const percent = progress.total > 0 ? Math.round(progress.done / progress.total * 100) : 0;
  const fullRun = progress.running && progress.singleId === null;
  const etaSeconds = useMemo(() => {
    if (!fullRun || !progress.startedAt || progress.done <= 0 || progress.total <= progress.done) return null;
    const elapsedMs = Date.now() - progress.startedAt;
    const rateMsPerItem = elapsedMs / progress.done;
    return Math.max(1, Math.round((rateMsPerItem * (progress.total - progress.done)) / 1000));
  }, [fullRun, progress.startedAt, progress.done, progress.total]);
  const selected = editingId === null ? null : animeList.find(item => item.id === editingId) || null;

  const auditItems = useMemo(() => animeList
    .filter(anime => anime.category !== 'secret')
    .map(anime => {
      const total = Math.max(0, Number(anime.episodes) || 0);
      const watched = Math.max(0, Number(anime.watchedEps) || 0);
      const released = anime.releasedEpisodes == null ? null : Math.max(0, Number(anime.releasedEpisodes) || 0);
      const airingLagGrace = anime.seasonProgress?.some(part => part.status === 'RELEASING') ? 2 : 0;
      const issues: string[] = [];
      if (total <= 0) issues.push('لا يوجد إجمالي حلقات موثّق');
      if (total > 0 && watched > total) issues.push('المشاهد أكبر من إجمالي الحلقات');
      if (total > 0 && released != null && released > total) issues.push('عدد الحلقات الصادرة أكبر من الإجمالي');
      if (released != null && watched > released + airingLagGrace) issues.push('المشاهد أكبر من الحلقات الصادرة حسب المصدر');
      if (anime.status === 'done' && total > 0 && watched < (released ?? total)) {
        issues.push(`الحالة «مكتمل» لكن المشاهد ${watched} من ${released ?? total} حلقة صدرت`);
      }
      const unaudited = !anime.episodeAuditAt;
      const needsSeasonBreakdown = !anime.seasonProgress?.length;
      return { anime, total, watched, released, issues, unaudited, needsSeasonBreakdown };
    }), [animeList]);

  const issueItems = auditItems.filter(item => item.issues.length > 0);
  const unauditedItems = auditItems.filter(item => item.unaudited);
  const noSeasonBreakdownItems = auditItems.filter(item => item.needsSeasonBreakdown);
  const auditRows = auditFilter === 'issues'
    ? issueItems
    : auditFilter === 'unaudited'
      ? unauditedItems
      : auditFilter === 'seasons'
        ? noSeasonBreakdownItems
        : auditItems;

  const toggleCollapsed = () => {
    const next = !collapsed;
    setLocalCollapsed(next);
    safeSet(COLLAPSED_KEY, String(next));
    onToggleCollapsed?.(next);
  };

  return (
    <section className="app-container pb-6">
      <div className="overflow-hidden rounded-2xl border border-cyan-500/20 bg-slate-900/55">
        <div className="flex flex-col gap-3 bg-gradient-to-l from-cyan-950/45 via-slate-900/70 to-violet-950/30 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-bold text-cyan-200 sm:text-lg">
              <ListChecks className="h-5 w-5" /> متتبع المواسم والتقدم والإصدارات
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              قسم واحد يجمع مواسم AniList، مواعيد الحلقات، حالات الأعمال التي تتابعها، والتنبيهات. آخر فحص: {timeAgo(lastCheckedAt)}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={onEnableNotifications} disabled={!notificationsSupported} className="touch-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-950/35 px-3 py-2 text-[11px] font-medium text-emerald-200 hover:bg-emerald-900/45 disabled:opacity-40 cursor-pointer" title={!notificationsSupported ? 'هذا المتصفح لا يدعم إشعارات النظام' : undefined}>
              {notificationsEnabled ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
              {notificationsEnabled ? 'التنبيهات مفعّلة' : 'تفعيل التنبيهات'}
            </button>
            <button onClick={toggleCollapsed} aria-expanded={!collapsed} className="touch-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2 text-[11px] font-medium text-slate-200 hover:bg-slate-800 cursor-pointer">
              {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
              {collapsed ? 'توسيع القسم' : 'تصغير القسم'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 px-4 pb-4 sm:px-5">
          {(['airing', 'upcoming', 'announced', 'hiatus', 'finished'] as const).map(key => (
            <div key={key} className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/55 px-3 py-2">
              <span style={{ color: TAB_META[key].color }}>{TAB_META[key].icon}</span>
              <div className="min-w-0">
                <div className="truncate text-[10px] text-slate-400">{TAB_META[key].label}</div>
                <div className="text-lg font-bold tabular-nums text-slate-100">{counts[key].toLocaleString('ar-EG')}</div>
              </div>
            </div>
          ))}
        </div>

        {collapsed ? (
          <div className="border-t border-slate-800 px-4 py-3 text-[11px] text-slate-400 sm:px-5">
            {tracked.length.toLocaleString('ar-EG')} عمل في المتابعة · {schedule.length.toLocaleString('ar-EG')} مواعيد حلقات ظاهرة · {progress.running ? 'الفحص يعمل الآن' : 'الفحص متوقف'} · {issueItems.length.toLocaleString('ar-EG')} ملاحظات بيانات.
          </div>
        ) : (
          <div className="space-y-4 border-t border-slate-800 p-4 sm:p-5">
            <section className="overflow-hidden rounded-xl border border-amber-500/20 bg-slate-950/45">
              <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="flex items-center gap-2 text-xs font-bold text-amber-200"><ShieldCheck className="h-4 w-4" /> تدقيق الأعداد واتساق السجل</h3>
                  <p className="mt-1 text-[10px] leading-relaxed text-slate-500">يفصل هذا التدقيق العدد المتوقع عن الحلقات الصادرة وعن تقدمك الشخصي. لا يغيّر الحالة «مكتمل/يتابع» تلقائياً؛ يعرض التناقض لكي تقرره أنت.</p>
                </div>
                <button onClick={() => setShowAuditPanel(value => !value)} aria-expanded={showAuditPanel} className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-amber-700/35 bg-amber-950/20 px-3 py-2 text-[10px] font-semibold text-amber-100 hover:bg-amber-900/30">
                  {showAuditPanel ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  {showAuditPanel ? 'إخفاء تفاصيل التدقيق' : 'عرض تفاصيل التدقيق'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 border-t border-slate-800 p-3 sm:grid-cols-4">
                {[
                  { label: 'ملاحظات تحتاج مراجعتك', value: issueItems.length, color: 'text-amber-200' },
                  { label: 'لم تُدقّق بعد', value: unauditedItems.length, color: 'text-sky-200' },
                  { label: 'من دون توزيع للمواسم', value: noSeasonBreakdownItems.length, color: 'text-violet-200' },
                  { label: 'عدد الأعمال في السجل', value: auditItems.length, color: 'text-slate-100' },
                ].map(metric => (
                  <div key={metric.label} className="rounded-lg border border-slate-800 bg-slate-900/65 p-2.5">
                    <div className="text-[9px] leading-relaxed text-slate-500">{metric.label}</div>
                    <div className={`mt-1 text-xl font-bold tabular-nums ${metric.color}`}>{metric.value.toLocaleString('ar-EG')}</div>
                  </div>
                ))}
              </div>
              {showAuditPanel && (
                <div className="space-y-3 border-t border-slate-800 p-3">
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      { id: 'issues', label: 'ملاحظات', count: issueItems.length },
                      { id: 'unaudited', label: 'تحتاج فحص المصدر', count: unauditedItems.length },
                      { id: 'seasons', label: 'تحتاج توزيع مواسم', count: noSeasonBreakdownItems.length },
                      { id: 'all', label: 'كل الأعمال', count: auditItems.length },
                    ] as Array<{ id: AuditFilter; label: string; count: number }>).map(item => (
                      <button key={item.id} onClick={() => setAuditFilter(item.id)} className={`rounded-lg px-2.5 py-1.5 text-[10px] ${auditFilter === item.id ? 'bg-amber-700 text-white' : 'border border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'}`}>
                        {item.label} · {item.count.toLocaleString('ar-EG')}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-2">
                    {auditRows.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-[11px] text-emerald-200">لا توجد سجلات في هذا العرض. هذا لا يعني أن كل الحالات مُتحقّق منها؛ افحص الأعمال ذات الأعداد غير المعروفة.</p>
                    ) : auditRows.map(({ anime, total, watched, released, issues, unaudited, needsSeasonBreakdown }) => (
                      <article key={anime.id} className="rounded-lg border border-slate-800 bg-slate-900/45 p-3">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-xs font-semibold text-slate-100">{anime.name}</strong>
                              {unaudited && <span className="rounded border border-sky-800/40 bg-sky-950/30 px-1.5 py-0.5 text-[9px] text-sky-200">لم يُدقّق</span>}
                              {needsSeasonBreakdown && <span className="rounded border border-violet-800/40 bg-violet-950/30 px-1.5 py-0.5 text-[9px] text-violet-200">لا يوجد توزيع مواسم</span>}
                            </div>
                            <div className="mt-1 text-[10px] text-slate-500">{anime.nameEn}</div>
                            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-400">
                              <span>شاهدت: <b className="text-violet-200">{watched.toLocaleString('ar-EG')}</b></span>
                              <span>صادر: <b className="text-emerald-200">{released == null ? 'غير معروف' : released.toLocaleString('ar-EG')}</b></span>
                              <span>الإجمالي: <b className="text-cyan-200">{total > 0 ? total.toLocaleString('ar-EG') : 'غير معروف'}</b></span>
                              <span>الحالة: <b className="text-slate-200">{STATUSES[anime.status]?.label ?? anime.status}</b></span>
                            </div>
                            {issues.map(issue => <div key={issue} className="mt-1 flex items-start gap-1.5 text-[10px] text-amber-300"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{issue}</div>)}
                            {anime.episodeAuditNote && <details className="mt-2 text-[10px] text-slate-500"><summary className="cursor-pointer text-cyan-300">ملاحظة مصدر العدد</summary><p className="mt-1 leading-relaxed">{anime.episodeAuditNote}</p></details>}
                            {anime.episodeAuditSourceUrl && <a href={anime.episodeAuditSourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:text-white">{anime.episodeAuditSourceLabel || 'فتح مصدر العدد'} <ExternalLink className="h-3 w-3" /></a>}
                          </div>
                          <button onClick={() => setEditingId(anime.id)} className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-cyan-700/35 bg-cyan-950/25 px-3 py-2 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-900/40">
                            <Settings2 className="h-3.5 w-3.5" /> تعديل الحلقات/المواسم
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                  <p className="text-[10px] leading-relaxed text-slate-600">العدد من المصدر قد يشمل أو يستثني الأفلام والحلقات الخاصة. استخدم محرر المواسم لتحديد ما يدخل في إجمالي السلسلة، ولا تُستخدم الحالة «مكتمل» كدليل على أن جميع الحلقات المعروفة قد شُوهدت.</p>
                </div>
              )}
            </section>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-cyan-200">
                  <RefreshCw className={`h-4 w-4 ${progress.running ? 'animate-spin' : ''}`} />
                  تدقيق المواسم وأعداد الحلقات
                </div>
                <p className="mt-1 text-[11px] text-slate-500">يعيد جلب الأجزاء اللاحقة وأعداد الحلقات الصادرة والمخططة، ويحاول الحفاظ على تقدم المشاهدة لكل موسم. بيانات المستخدم لا تُستبدل إلا حسب المطابقة.</p>
              </div>
              {fullRun ? (
                <button onClick={onCancel} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-700/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200 hover:bg-rose-900/50"><X className="h-3.5 w-3.5" /> إيقاف الفحص</button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={onCheckQuick}
                    disabled={progress.running || quickCheckCount === 0}
                    title="يفحص الأعمال قيد المتابعة أو القادمة أو غير المفحوصة بعد فقط"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-950/45 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/60 disabled:opacity-50"
                  >
                    <Zap className="h-3.5 w-3.5" /> فحص سريع ({quickCheckCount.toLocaleString('ar-EG')})
                  </button>
                  <button onClick={onCheckAll} disabled={progress.running} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-700 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-600 disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" /> فحص الكل الآن</button>
                </div>
              )}
            </div>

            {fullRun && (
              <div>
                <div className="mb-1 flex justify-between text-[10px] text-slate-400">
                  <span>تم فحص {progress.done.toLocaleString('ar-EG')} من {progress.total.toLocaleString('ar-EG')} عملاً{etaSeconds ? ` · متبقٍ ~${etaSeconds}ث` : ''}</span>
                  <span>{percent.toLocaleString('ar-EG')}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${percent}%` }} /></div>
              </div>
            )}
            {progress.error && !progress.running && <div role="status" className="rounded-lg border border-rose-900/40 bg-rose-950/25 px-3 py-2 text-[11px] text-rose-200">تعذر بعض الفحوص: {progress.error}. بقيت بياناتك السابقة محفوظة.</div>}

            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'all', label: 'كل الأعمال', count: tracked.length },
                ...(['airing', 'upcoming', 'announced', 'hiatus', 'finished'] as const).map(id => ({ id, label: TAB_META[id].label, count: counts[id] })),
              ] as Array<{ id: TrackerTab; label: string; count: number }>).map(item => (
                <button key={item.id} onClick={() => { setTab(item.id); setShowAll(false); }} className={`rounded-lg px-3 py-1.5 text-[11px] transition ${tab === item.id ? 'bg-cyan-700 text-white' : 'border border-slate-800 bg-slate-950/50 text-slate-400 hover:text-slate-100'}`}>
                  {item.label} · {item.count.toLocaleString('ar-EG')}
                </button>
              ))}
            </div>

            {visible.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">لا توجد أعمال في هذا التصنيف. أضف العمل إلى حالة متابعة ثم حدّث المواسم.</div>
            ) : (
              <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                {visible.map(({ anime, kind }) => {
                  const info = anime.seasonInfo;
                  const progressKnown = Array.isArray(anime.seasonProgress) && anime.seasonProgress.length > 0;
                  const completionTarget = anime.releasedEpisodes ?? anime.episodes;
                  const isInconsistent = anime.status === 'done' && completionTarget > 0 && anime.watchedEps < completionTarget;
                  return (
                    <article key={anime.id} className="flex min-w-0 gap-3 rounded-xl border border-slate-800 bg-slate-950/45 p-3 sm:p-4">
                      {anime.imageUrl ? <img src={anime.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-20 w-14 shrink-0 rounded-lg object-cover" /> : <div className="flex h-20 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-slate-600">{['MOVIE','FILM'].includes(String(anime.mediaFormat || '').toUpperCase()) ? <Film className="h-5 w-5" /> : <Tv className="h-5 w-5" />}</div>}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="max-w-full text-xs font-bold text-slate-100">{anime.name}</strong>
                          <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px]" style={{ color: TAB_META[kind].color, borderColor: `${TAB_META[kind].color}55`, backgroundColor: `${TAB_META[kind].color}10` }}>
                            {TAB_META[kind].icon}{TAB_META[kind].label}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-[10px] text-slate-500">{anime.nameEn}</div>
                        <div className="mt-2 text-[11px] text-slate-300">{dateLabel(anime)}</div>
                        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-400">
                          <span>المشاهد: <b className="text-violet-200">{Math.max(0, anime.watchedEps).toLocaleString('ar-EG')}</b></span>
                          <span>الصادر: <b className="text-emerald-200">{Number.isFinite(anime.releasedEpisodes) ? Number(anime.releasedEpisodes).toLocaleString('ar-EG') : '—'}</b></span>
                          <span>الإجمالي: <b className="text-cyan-200">{anime.episodes > 0 ? anime.episodes.toLocaleString('ar-EG') : 'غير معروف'}</b></span>
                          <span>المواسم المسجلة: <b className="text-slate-200">{anime.seasonProgress?.length || 0}</b></span>
                        </div>
                        {isInconsistent && <div className="mt-2 text-[10px] text-amber-300">راجع الحالة: العمل محدد «مكتمل» لكن تقدمك أقل من الإجمالي.</div>}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button onClick={() => setEditingId(anime.id)} className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-800/75 px-3 py-1.5 text-[10px] font-semibold text-cyan-50 hover:bg-cyan-700">
                            <Settings2 className="h-3.5 w-3.5" /> {progressKnown ? 'تعديل تقدم المواسم' : 'تحديد حلقات كل موسم'}
                          </button>
                          {info?.siteUrl && <a href={info.siteUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[10px] text-cyan-300 hover:text-white">AniList <ExternalLink className="h-3 w-3" /></a>}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            {filtered.length > 8 && <button onClick={() => setShowAll(v => !v)} className="w-full rounded-lg border border-slate-800 bg-slate-950/60 py-2 text-[11px] text-cyan-200 hover:bg-slate-800">{showAll ? 'عرض أقل' : `عرض كل الأعمال (${filtered.length.toLocaleString('ar-EG')})`}</button>}

            <div className="border-t border-slate-800 pt-4">
              <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-200"><Bell className="h-4 w-4 text-amber-300" /> جدول الحلقات القادمة</h3>
              {schedule.length ? (
                <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
                  {schedule.map(({ anime }) => (
                    <div key={anime.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/60 px-3 py-2 text-[11px]">
                      <span className="min-w-0 truncate text-slate-200">{anime.name} · الحلقة {anime.seasonInfo?.nextEpisode ?? 'القادمة'}</span>
                      <span className="shrink-0 text-cyan-300">{dateLabel(anime)}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="text-[11px] text-slate-500">لا توجد مواعيد حلقات قادمة مؤكدة في البيانات الحالية.</p>}
              <p className="mt-2 text-[10px] leading-relaxed text-slate-500">إشعارات المتصفح تعمل عندما تكون الصفحة مفتوحة ومسموحاً لها بإظهار الإشعارات. استمرار الإشعار بعد إغلاقها يحتاج Push وخادماً مجدولاً. بيانات المواسم من AniList وقد تتغير بعد تأكيد الاستوديو.</p>
            </div>
          </div>
        )}
      </div>

      {selected && <SeasonProgressModal anime={selected} onClose={() => setEditingId(null)} onSave={onSaveSeasonProgress} />}
    </section>
  );
};
