import React, { useMemo, useState } from 'react';
import {
  AlertTriangle, Bell, BellRing, CalendarDays, CheckCircle2, ChevronDown, ChevronUp, Clock3,
  ExternalLink, Film, Hammer, Radio, RefreshCw, X, PauseCircle, ListChecks, Tv, Settings2, ShieldCheck, Zap,
} from 'lucide-react';
import { AnimeItem, AnimeSeasonProgress } from '../types';
import { STATUSES } from '../data/constants';
import { isQuickCheckTarget, SeasonCheckProgress } from '../hooks/useSeasonChecker';
import {
  describeSeasonInfo, formatSeasonDate,
} from '../lib/seasons';
import { safeGet, safeSet } from '../lib/storage';
import { SeasonProgressModal } from './SeasonProgressModal';
import { formatDateTime, translate, useI18n, type Language } from '../lib/i18n';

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
const TAB_META: Record<Exclude<TrackerTab, 'all'>, { color: string; icon: React.ReactNode }> = {
  airing: { color: '#34d399', icon: <Radio className="h-3.5 w-3.5" /> },
  upcoming: { color: '#38bdf8', icon: <CalendarDays className="h-3.5 w-3.5" /> },
  announced: { color: '#c4b5fd', icon: <Hammer className="h-3.5 w-3.5" /> },
  hiatus: { color: '#fb7185', icon: <PauseCircle className="h-3.5 w-3.5" /> },
  finished: { color: '#94a3b8', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
};

function trackerKind(anime: AnimeItem): Exclude<TrackerTab, 'all'> {
  const kind = anime.seasonInfo?.kind;
  if (kind === 'airing' || kind === 'upcoming' || kind === 'announced' || kind === 'hiatus') return kind;
  const manual = (anime.nextRelease?.type || '').toLowerCase();
  if (manual.includes('\u064a\u0639\u0631\u0636') || manual.includes('air')) return 'airing';
  if (manual.includes('\u0642\u0627\u062f\u0645') || manual.includes('\u0645\u0648\u0639\u062f') || manual.includes('upcoming')) return 'upcoming';
  if (manual.includes('\u0625\u0646\u062a\u0627\u062c') || manual.includes('\u0645\u0639\u0644\u0646') || manual.includes('production')) return 'announced';
  return 'finished';
}

function dateLabel(anime: AnimeItem, lang: Language): string {
  const info = anime.seasonInfo;
  if (!info && anime.nextRelease) return `${anime.nextRelease.type}: ${anime.nextRelease.title} · ${anime.nextRelease.date}`;
  if (!info) return translate(lang, 'tracking.noDateDoc');
  if (info.kind === 'airing' && info.nextAiringAt) {
    const date = new Date(info.nextAiringAt * 1000);
    const when = formatDateTime(date, lang);
    return info.nextEpisode ? translate(lang, 'tracking.epAt', { ep: info.nextEpisode, when }) : when;
  }
  if (info.kind === 'upcoming' && info.date) return formatSeasonDate(info.date, lang) || info.date;
  if (info.kind === 'announced' && info.date) return translate(lang, 'tracking.expectedDate', { date: info.date });
  if (info.kind === 'hiatus') return describeSeasonInfo(info, undefined, lang);
  return describeSeasonInfo(info, undefined, lang);
}

function timeAgo(iso: string | null, lang: Language): string {
  if (!iso) return translate(lang, 'tracking.notCheckedYet');
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return translate(lang, 'tracking.unknownCheckTime');
  const mins = Math.max(0, Math.round((Date.now() - parsed) / 60000));
  if (mins < 1) return translate(lang, 'tracking.justNow');
  if (mins < 60) return translate(lang, 'tracking.minsAgo', { count: mins });
  const hours = Math.round(mins / 60);
  if (hours < 24) return translate(lang, 'tracking.hoursAgo', { count: hours });
  return translate(lang, 'tracking.daysAgo', { count: Math.round(hours / 24) });
}

export const MediaTrackingSection: React.FC<Props> = ({
  animeList, progress, lastCheckedAt, onCheckAll, onCheckQuick, onCancel,
  notificationsEnabled, notificationsSupported, onEnableNotifications, onSaveSeasonProgress,
  collapsed: syncedCollapsed, onToggleCollapsed,
}) => {
  const { t, lang, statusLabel, fmtNum } = useI18n();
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
      if (total <= 0) issues.push(t('tracking.issueNoTotal'));
      if (total > 0 && watched > total) issues.push(t('tracking.issueOverTotal'));
      if (total > 0 && released != null && released > total) issues.push(t('tracking.issueReleasedOverTotal'));
      if (released != null && watched > released + airingLagGrace) issues.push(t('tracking.issueOverReleased'));
      if (anime.status === 'done' && total > 0 && watched < (released ?? total)) {
        issues.push(t('tracking.issueDoneMismatch', { watched: fmtNum(watched), total: fmtNum(released ?? total) }));
      }
      const unaudited = !anime.episodeAuditAt;
      const needsSeasonBreakdown = !anime.seasonProgress?.length;
      return { anime, total, watched, released, issues, unaudited, needsSeasonBreakdown };
    }), [animeList, t, fmtNum]);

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
              <ListChecks className="h-5 w-5" /> {t('tracking.heading')}
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              {t('tracking.subheading')} {t('tracking.lastCheck', { when: timeAgo(lastCheckedAt, lang) })}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={onEnableNotifications} disabled={!notificationsSupported} className="touch-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-950/35 px-3 py-2 text-[11px] font-medium text-emerald-200 hover:bg-emerald-900/45 disabled:opacity-40 cursor-pointer" title={!notificationsSupported ? t('tracking.notifUnsupported') : undefined}>
              {notificationsEnabled ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
              {notificationsEnabled ? t('tracking.notifOn') : t('tracking.notifOff')}
            </button>
            <button onClick={toggleCollapsed} aria-expanded={!collapsed} className="touch-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2 text-[11px] font-medium text-slate-200 hover:bg-slate-800 cursor-pointer">
              {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
              {collapsed ? t('tracking.expand') : t('tracking.collapse')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 px-4 pb-4 sm:px-5">
          {(['airing', 'upcoming', 'announced', 'hiatus', 'finished'] as const).map(key => (
            <div key={key} className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/55 px-3 py-2">
              <span style={{ color: TAB_META[key].color }}>{TAB_META[key].icon}</span>
              <div className="min-w-0">
                <div className="truncate text-[10px] text-slate-400">{t(`tracking.tab${key.charAt(0).toUpperCase() + key.slice(1)}` as Parameters<typeof t>[0])}</div>
                <div className="text-lg font-bold tabular-nums text-slate-100">{fmtNum(counts[key])}</div>
              </div>
            </div>
          ))}
        </div>

        {collapsed ? (
          <div className="border-t border-slate-800 px-4 py-3 text-[11px] text-slate-400 sm:px-5">
            {t('tracking.summaryLine', { tracked: fmtNum(tracked.length), schedule: fmtNum(schedule.length), state: progress.running ? t('tracking.running') : t('tracking.stopped'), issues: fmtNum(issueItems.length) })}
          </div>
        ) : (
          <div className="space-y-4 border-t border-slate-800 p-4 sm:p-5">
            <section className="overflow-hidden rounded-xl border border-amber-500/20 bg-slate-950/45">
              <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="flex items-center gap-2 text-xs font-bold text-amber-200"><ShieldCheck className="h-4 w-4" /> {t('tracking.auditTitle')}</h3>
                  <p className="mt-1 text-[10px] leading-relaxed text-slate-500">{t('tracking.auditDesc')}</p>
                </div>
                <button onClick={() => setShowAuditPanel(value => !value)} aria-expanded={showAuditPanel} className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-amber-700/35 bg-amber-950/20 px-3 py-2 text-[10px] font-semibold text-amber-100 hover:bg-amber-900/30">
                  {showAuditPanel ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  {showAuditPanel ? t('tracking.auditHide') : t('tracking.auditShow')}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 border-t border-slate-800 p-3 sm:grid-cols-4">
                {[
                  { label: t('tracking.auditIssuesLabel'), value: issueItems.length, color: 'text-amber-200' },
                  { label: t('tracking.auditUnauditedLabel'), value: unauditedItems.length, color: 'text-sky-200' },
                  { label: t('tracking.auditNoBreakdownLabel'), value: noSeasonBreakdownItems.length, color: 'text-violet-200' },
                  { label: t('tracking.auditTotalLabel'), value: auditItems.length, color: 'text-slate-100' },
                ].map(metric => (
                  <div key={metric.label} className="rounded-lg border border-slate-800 bg-slate-900/65 p-2.5">
                    <div className="text-[9px] leading-relaxed text-slate-500">{metric.label}</div>
                    <div className={`mt-1 text-xl font-bold tabular-nums ${metric.color}`}>{fmtNum(metric.value)}</div>
                  </div>
                ))}
              </div>
              {showAuditPanel && (
                <div className="space-y-3 border-t border-slate-800 p-3">
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      { id: 'issues', label: t('tracking.auditFilterIssues'), count: issueItems.length },
                      { id: 'unaudited', label: t('tracking.auditFilterUnaudited'), count: unauditedItems.length },
                      { id: 'seasons', label: t('tracking.auditFilterSeasons'), count: noSeasonBreakdownItems.length },
                      { id: 'all', label: t('tracking.auditFilterAll'), count: auditItems.length },
                    ] as Array<{ id: AuditFilter; label: string; count: number }>).map(item => (
                      <button key={item.id} onClick={() => setAuditFilter(item.id)} className={`rounded-lg px-2.5 py-1.5 text-[10px] ${auditFilter === item.id ? 'bg-amber-700 text-white' : 'border border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'}`}>
                        {item.label} · {fmtNum(item.count)}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-2">
                    {auditRows.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-[11px] text-emerald-200">{t('tracking.auditEmpty')}</p>
                    ) : auditRows.map(({ anime, total, watched, released, issues, unaudited, needsSeasonBreakdown }) => (
                      <article key={anime.id} className="rounded-lg border border-slate-800 bg-slate-900/45 p-3">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-xs font-semibold text-slate-100">{anime.name}</strong>
                              {unaudited && <span className="rounded border border-sky-800/40 bg-sky-950/30 px-1.5 py-0.5 text-[9px] text-sky-200">{t('tracking.badgeUnaudited')}</span>}
                              {needsSeasonBreakdown && <span className="rounded border border-violet-800/40 bg-violet-950/30 px-1.5 py-0.5 text-[9px] text-violet-200">{t('tracking.badgeNoBreakdown')}</span>}
                            </div>
                            <div className="mt-1 text-[10px] text-slate-500">{anime.nameEn}</div>
                            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-400">
                              <span>{t('tracking.labelWatched')} <b className="text-violet-200">{fmtNum(watched)}</b></span>
                              <span>{t('tracking.labelReleased')} <b className="text-emerald-200">{released == null ? t('card.unknown') : fmtNum(released)}</b></span>
                              <span>{t('tracking.labelTotal')} <b className="text-cyan-200">{total > 0 ? fmtNum(total) : t('card.unknown')}</b></span>
                              <span>{t('tracking.labelStatus')} <b className="text-slate-200">{statusLabel(anime.status)}</b></span>
                            </div>
                            {issues.map(issue => <div key={issue} className="mt-1 flex items-start gap-1.5 text-[10px] text-amber-300"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{issue}</div>)}
                            {anime.episodeAuditNote && <details className="mt-2 text-[10px] text-slate-500"><summary className="cursor-pointer text-cyan-300">{t('tracking.auditNoteSummary')}</summary><p className="mt-1 leading-relaxed">{anime.episodeAuditNote}</p></details>}
                            {anime.episodeAuditSourceUrl && <a href={anime.episodeAuditSourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:text-white">{anime.episodeAuditSourceLabel || t('tracking.auditOpenSource')} <ExternalLink className="h-3 w-3" /></a>}
                          </div>
                          <button onClick={() => setEditingId(anime.id)} className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-cyan-700/35 bg-cyan-950/25 px-3 py-2 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-900/40">
                            <Settings2 className="h-3.5 w-3.5" /> {t('tracking.editSeasonsBtn')}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                  <p className="text-[10px] leading-relaxed text-slate-600">{t('tracking.auditFootnote')}</p>
                </div>
              )}
            </section>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-cyan-200">
                  <RefreshCw className={`h-4 w-4 ${progress.running ? 'animate-spin' : ''}`} />
                  {t('tracking.checkTitle')}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">{t('tracking.checkDesc')}</p>
              </div>
              {fullRun ? (
                <button onClick={onCancel} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-700/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200 hover:bg-rose-900/50"><X className="h-3.5 w-3.5" /> {t('tracking.stopCheck')}</button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={onCheckQuick}
                    disabled={progress.running || quickCheckCount === 0}
                    title={t('tracking.quickCheckTitle')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-950/45 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/60 disabled:opacity-50"
                  >
                    <Zap className="h-3.5 w-3.5" /> {t('tracking.quickCheckBtn', { count: fmtNum(quickCheckCount) })}
                  </button>
                  <button onClick={onCheckAll} disabled={progress.running} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-700 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-600 disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" /> {t('tracking.checkAllBtn')}</button>
                </div>
              )}
            </div>

            {fullRun && (
              <div>
                <div className="mb-1 flex justify-between text-[10px] text-slate-400">
                  <span>{t('tracking.progressLine', { done: fmtNum(progress.done), total: fmtNum(progress.total) })}{etaSeconds ? t('tracking.etaSuffix', { sec: fmtNum(etaSeconds) }) : ''}</span>
                  <span>{fmtNum(percent)}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${percent}%` }} /></div>
              </div>
            )}
            {progress.error && !progress.running && <div role="status" className="rounded-lg border border-rose-900/40 bg-rose-950/25 px-3 py-2 text-[11px] text-rose-200">{t('tracking.checkError', { error: progress.error })}</div>}

            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'all', label: t('tracking.auditFilterAll'), count: tracked.length },
                ...(['airing', 'upcoming', 'announced', 'hiatus', 'finished'] as const).map(id => ({ id, label: t(`tracking.tab${id.charAt(0).toUpperCase() + id.slice(1)}` as Parameters<typeof t>[0]), count: counts[id] })),
              ] as Array<{ id: TrackerTab; label: string; count: number }>).map(item => (
                <button key={item.id} onClick={() => { setTab(item.id); setShowAll(false); }} className={`rounded-lg px-3 py-1.5 text-[11px] transition ${tab === item.id ? 'bg-cyan-700 text-white' : 'border border-slate-800 bg-slate-950/50 text-slate-400 hover:text-slate-100'}`}>
                  {item.label} · {fmtNum(item.count)}
                </button>
              ))}
            </div>

            {visible.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">{t('tracking.emptyFilter')}</div>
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
                            {TAB_META[kind].icon}{t(`tracking.tab${kind.charAt(0).toUpperCase() + kind.slice(1)}` as Parameters<typeof t>[0])}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-[10px] text-slate-500">{anime.nameEn}</div>
                        <div className="mt-2 text-[11px] text-slate-300">{dateLabel(anime, lang)}</div>
                        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-400">
                          <span>{t('tracking.labelWatchedAlt')} <b className="text-violet-200">{fmtNum(Math.max(0, anime.watchedEps))}</b></span>
                          <span>{t('tracking.labelReleasedAlt')} <b className="text-emerald-200">{Number.isFinite(anime.releasedEpisodes) ? fmtNum(Number(anime.releasedEpisodes)) : '—'}</b></span>
                          <span>{t('tracking.labelTotal')} <b className="text-cyan-200">{anime.episodes > 0 ? fmtNum(anime.episodes) : t('card.unknown')}</b></span>
                          <span>{t('tracking.labelSeasonsCount')} <b className="text-slate-200">{anime.seasonProgress?.length || 0}</b></span>
                        </div>
                        {isInconsistent && <div className="mt-2 text-[10px] text-amber-300">{t('tracking.inconsistentWarn')}</div>}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button onClick={() => setEditingId(anime.id)} className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-800/75 px-3 py-1.5 text-[10px] font-semibold text-cyan-50 hover:bg-cyan-700">
                            <Settings2 className="h-3.5 w-3.5" /> {progressKnown ? t('tracking.editProgress') : t('tracking.setSeasonEps')}
                          </button>
                          {info?.siteUrl && <a href={info.siteUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[10px] text-cyan-300 hover:text-white">AniList <ExternalLink className="h-3 w-3" /></a>}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            {filtered.length > 8 && <button onClick={() => setShowAll(v => !v)} className="w-full rounded-lg border border-slate-800 bg-slate-950/60 py-2 text-[11px] text-cyan-200 hover:bg-slate-800">{showAll ? t('tracking.showLess') : t('tracking.showAll', { count: fmtNum(filtered.length) })}</button>}

            <div className="border-t border-slate-800 pt-4">
              <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-200"><Bell className="h-4 w-4 text-amber-300" /> {t('tracking.scheduleTitle')}</h3>
              {schedule.length ? (
                <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
                  {schedule.map(({ anime }) => (
                    <div key={anime.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/60 px-3 py-2 text-[11px]">
                      <span className="min-w-0 truncate text-slate-200">{t('tracking.scheduleEp', { name: anime.name, ep: anime.seasonInfo?.nextEpisode ?? t('tracking.nextEpFallback') })}</span>
                      <span className="shrink-0 text-cyan-300">{dateLabel(anime, lang)}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="text-[11px] text-slate-500">{t('tracking.scheduleEmpty')}</p>}
              <p className="mt-2 text-[10px] leading-relaxed text-slate-500">{t('tracking.scheduleFootnote')}</p>
            </div>
          </div>
        )}
      </div>

      {selected && <SeasonProgressModal anime={selected} onClose={() => setEditingId(null)} onSave={onSaveSeasonProgress} />}
    </section>
  );
};
