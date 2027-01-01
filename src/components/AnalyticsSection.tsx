import React, { useState } from 'react';
import { AnimeItem } from '../types';
import { BarChart3, Clock, Copy, Check, Film, Tv } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface AnalyticsSectionProps {
  animeList: AnimeItem[];
}

export const AnalyticsSection: React.FC<AnalyticsSectionProps> = ({ animeList }) => {
  const { t, lang, fmtNum, fmtDec, fmtDuration } = useI18n();
  const [copied, setCopied] = useState(false);

  let doneEps = 0;
  let watchingEps = 0;
  let pausedEps = 0;
  let upcomingEps = 0;
  let totalMins = 0;
  let totalWatchedEps = 0;
  let watchedFilms = 0;
  let watchedSpecials = 0;
  let totalExpectedEps = 0;
  let totalConfirmedReleasedEps = 0;
  let unknownReleaseRows = 0;
  let unknownEpisodeTotals = 0;

  const validRuntime = (runtime: number | null | undefined) =>
    Number.isFinite(Number(runtime)) && Number(runtime) >= 1 && Number(runtime) <= 300
      ? Number(runtime)
      : 23;
  const clampWatched = (watched: number, total: number) => {
    const safeWatched = Math.max(0, Math.trunc(Number(watched) || 0));
    return total > 0 ? Math.min(total, safeWatched) : safeWatched;
  };

  animeList.forEach(anime => {
    const knownTotal = Math.max(0, Number(anime.episodes) || 0);
    const watched = clampWatched(anime.watchedEps, knownTotal);
    const currentParts = anime.seasonProgress || [];

    if (currentParts.length > 0) {
      const seriesParts = currentParts.filter(part => part.includeInSeriesTotal);
      const seasonKnownTotal = seriesParts.reduce((sum, part) => sum + Math.max(0, part.episodes), 0);
      // Keep a previous audited whole-series count visible if AniList later returns incomplete
      // per-season totals; the unknown season rows remain separately visible in the audit metric.
      totalExpectedEps += Math.max(seasonKnownTotal, knownTotal);
      unknownEpisodeTotals += seriesParts.filter(part => part.episodes <= 0).length;
      const partReleasedKnown = seriesParts.every(part => part.releasedEpisodes != null);
      const partReleasedTotal = seriesParts.reduce((sum, part) => sum + Math.max(0, part.releasedEpisodes ?? 0), 0);
      totalConfirmedReleasedEps += !partReleasedKnown && anime.releasedEpisodes != null
        ? Math.max(partReleasedTotal, anime.releasedEpisodes)
        : partReleasedTotal;
      unknownReleaseRows += seriesParts.filter(part => part.releasedEpisodes == null).length;
      // Season breakdown is the source of truth after it exists. TV/ONA parts count as episodes;
      // films and specials still contribute to watch-time but don't inflate series episode totals.
      const includedWatched = currentParts
        .filter(part => part.includeInSeriesTotal)
        .reduce((sum, part) => sum + clampWatched(part.watchedEpisodes, part.episodes), 0);
      const outsideRows = currentParts.filter(part => !part.includeInSeriesTotal);
      watchedFilms += outsideRows.filter(part =>
        String(part.format || '').toUpperCase() === 'MOVIE' && clampWatched(part.watchedEpisodes, part.episodes) > 0
      ).length;
      watchedSpecials += outsideRows.filter(part =>
        ['SPECIAL', 'OVA'].includes(String(part.format || '').toUpperCase()) &&
        clampWatched(part.watchedEpisodes, part.episodes) > 0
      ).length;

      if (anime.status === 'done') doneEps += includedWatched;
      else if (anime.status === 'watching') watchingEps += includedWatched;
      else if (anime.status === 'paused' || anime.status === 'partial') pausedEps += includedWatched;
      if (anime.status === 'upcoming') {
        upcomingEps += currentParts
          .filter(part => part.includeInSeriesTotal)
          .reduce((sum, part) => sum + Math.max(0, part.episodes), 0);
      }

      totalWatchedEps += includedWatched;
      totalMins += currentParts.reduce((sum, part) => {
        const partWatched = clampWatched(part.watchedEpisodes, part.episodes);
        return sum + partWatched * validRuntime(part.episodeMinutes ?? anime.episodeMinutes);
      }, 0);
      return;
    }

    // Without a per-season breakdown, trust the stored watched counter. Do not infer a full watch
    // merely because the status is marked "done"; episode-count corrections can reveal old conflicts.
    const isMovie = ['MOVIE', 'FILM'].includes(String(anime.mediaFormat || '').toUpperCase());
    const isStandalone = isMovie || ['SPECIAL', 'OVA'].includes(String(anime.mediaFormat || '').toUpperCase());
    if (isMovie && watched > 0) watchedFilms += 1;
    if (!isMovie && ['SPECIAL', 'OVA'].includes(String(anime.mediaFormat || '').toUpperCase()) && watched > 0) watchedSpecials += 1;

    if (!isStandalone) {
      if (knownTotal > 0) totalExpectedEps += knownTotal;
      else unknownEpisodeTotals += 1;
      if (anime.releasedEpisodes == null) unknownReleaseRows += 1;
      else totalConfirmedReleasedEps += Math.max(0, anime.releasedEpisodes);
      if (anime.status === 'done') doneEps += watched;
      else if (anime.status === 'watching') watchingEps += watched;
      else if (anime.status === 'paused' || anime.status === 'partial') pausedEps += watched;
      if (anime.status === 'upcoming') upcomingEps += knownTotal;
      totalWatchedEps += watched;
    }

    totalMins += watched * validRuntime(anime.episodeMinutes);
  });

  totalWatchedEps = Math.max(0, totalWatchedEps);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const days = (totalMins / (60 * 24)).toFixed(1);

  const unwatchedEps = Math.max(0, totalExpectedEps - (doneEps + watchingEps + pausedEps + upcomingEps));
  const sumAllActive = Math.max(totalExpectedEps, doneEps + watchingEps + pausedEps + upcomingEps + unwatchedEps, 1);
  const donePct = ((doneEps / sumAllActive) * 100).toFixed(1);
  const watchPct = ((watchingEps / sumAllActive) * 100).toFixed(1);
  const pausePct = ((pausedEps / sumAllActive) * 100).toFixed(1);
  const upPct = ((upcomingEps / sumAllActive) * 100).toFixed(1);
  const unwatchedPct = ((unwatchedEps / sumAllActive) * 100).toFixed(1);

  const copyGeminiPrompt = async () => {
    const jsonStr = JSON.stringify(
      animeList.map(a => ({
        id: a.id,
        name: a.name,
        nameEn: a.nameEn,
        status: a.status,
        category: a.category,
        mediaFormat: a.mediaFormat ?? null,
        episodes: a.episodes,
        releasedEpisodes: a.releasedEpisodes ?? null,
        watchedEps: a.watchedEps,
        episodeMinutes: a.episodeMinutes ?? null,
        rating: a.rating,
        globalRating: a.globalRating ?? null,
        metadataSource: a.metadataSource ?? null,
        episodeAuditAt: a.episodeAuditAt ?? null,
        episodeAuditSourceUrl: a.episodeAuditSourceUrl ?? null,
        episodeAuditNote: a.episodeAuditNote ?? null,
        seasonInfo: a.seasonInfo ? {
          kind: a.seasonInfo.kind,
          title: a.seasonInfo.title,
          date: a.seasonInfo.date,
          nextEpisode: a.seasonInfo.nextEpisode,
          nextAiringAt: a.seasonInfo.nextAiringAt,
        } : null,
        seasonProgress: (a.seasonProgress ?? []).map(part => ({
          key: part.key,
          title: part.title,
          format: part.format,
          episodes: part.episodes,
          releasedEpisodes: part.releasedEpisodes,
          watchedEpisodes: part.watchedEpisodes,
          episodeMinutes: part.episodeMinutes ?? null,
          includeInSeriesTotal: part.includeInSeriesTotal,
          source: part.source,
          startDate: part.startDate,
          siteUrl: part.siteUrl ?? null,
        })),
        synopsis: a.synopsis
      })),
      null,
      2
    );

    const fullPrompt = `${t('analytics.geminiPromptIntro')}\n\n\`\`\`json\n${jsonStr}\n\`\`\`\n\n${t('analytics.geminiPromptOutro')}`;
    const fallbackCopy = () => {
      const textArea = document.createElement('textarea');
      textArea.value = fullPrompt;
      textArea.setAttribute('readonly', '');
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      document.body.appendChild(textArea);
      textArea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textArea);
      if (!copied) throw new Error('Clipboard copy was rejected');
    };

    try {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(fullPrompt);
        } catch {
          fallbackCopy();
        }
      } else {
        fallbackCopy();
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(false);
    }
  };

  const startedCount = animeList.filter(a => (Number(a.watchedEps) || 0) > 0 || a.seasonProgress?.some(part => (Number(part.watchedEpisodes) || 0) > 0)).length;
  const bars = [
    { label: t('analytics.barDone', { count: fmtNum(doneEps) }), pct: Number(donePct) || 0, color: 'var(--app-status-done)' },
    { label: t('analytics.barWatching', { count: fmtNum(watchingEps) }), pct: Number(watchPct) || 0, color: 'var(--app-status-watching)' },
    { label: t('analytics.barPaused', { count: fmtNum(pausedEps) }), pct: Number(pausePct) || 0, color: 'var(--app-status-paused)' },
    { label: t('analytics.barUpcoming', { count: fmtNum(upcomingEps) }), pct: Number(upPct) || 0, color: 'var(--app-status-upcoming)' },
    { label: t('analytics.barUnwatched', { count: fmtNum(unwatchedEps) }), pct: Number(unwatchedPct) || 0, color: 'var(--app-status-neutral)' },
  ];

  return (
    <section className="app-container py-5 sm:py-6" data-lang={lang}>
      <div className="app-panel border rounded-2xl p-4 sm:p-6 backdrop-blur-sm shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--app-border)] pb-4 mb-5">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5" style={{ color: 'var(--app-accent-text)' }} />
            <h2 className="text-base sm:text-lg font-semibold text-[var(--app-text)]">
              {t('analytics.title')}
            </h2>
          </div>
          <button
            onClick={copyGeminiPrompt}
            className="touch-btn app-accent-soft-btn flex items-center justify-center gap-1.5 px-3 py-1.5 border rounded-lg text-xs font-medium transition-all active:scale-95 cursor-pointer self-start sm:self-auto"
          >
            {copied ? <Check className="w-3.5 h-3.5" style={{ color: 'var(--app-success-text)' }} /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? t('analytics.copied') : t('analytics.copy')}</span>
          </button>
        </div>

        <p className="mb-4 text-[11px] sm:text-xs leading-relaxed text-[var(--app-text-muted)]">
          {t('analytics.desc')}
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
          {/* Status Percentages Breakdown */}
          <div className="space-y-3.5">
            {bars.map(bar => (
              <div key={bar.label}>
                <div className="flex justify-between text-xs mb-1 gap-2">
                  <span className="font-medium" style={{ color: bar.color }}>{bar.label}</span>
                  <span className="font-mono tabular-nums text-[var(--app-text-muted)]" dir="ltr">
                    {fmtDec(bar.pct, 1)}%
                  </span>
                </div>
                <div className="h-2 rounded-full overflow-hidden bg-[var(--app-bg)]">
                  <div
                    className="h-full transition-all duration-500 rounded-full"
                    style={{ width: `${Math.min(100, Math.max(0, bar.pct))}%`, backgroundColor: bar.color }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Time & Episode Counter Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
            <div className="app-inset border p-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-center">
              <Tv className="w-5 h-5 mb-2" style={{ color: 'var(--app-accent-text)' }} />
              <div className="text-[11px] sm:text-xs text-[var(--app-text-muted)]">{t('analytics.kpiStarted')}</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1" style={{ color: 'var(--app-accent-text)' }}>
                {fmtNum(startedCount)}
              </div>
              <div className="text-[10px] sm:text-[11px] text-[var(--app-text-muted)] mt-0.5">{t('analytics.kpiStartedSub')}</div>
            </div>
            <div className="app-inset border p-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-center">
              <Tv className="w-5 h-5 mb-2" style={{ color: 'var(--app-info-text)' }} />
              <div className="text-[11px] sm:text-xs text-[var(--app-text-muted)]">{t('analytics.kpiExpected')}</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1" style={{ color: 'var(--app-info-text)' }}>
                {fmtNum(totalExpectedEps)}
              </div>
              <div className="text-[10px] sm:text-[11px] text-[var(--app-text-muted)] mt-0.5">
                {t('analytics.kpiExpectedSub', { count: fmtNum(unknownEpisodeTotals) })}
              </div>
            </div>
            <div className="app-inset border p-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-center">
              <Check className="w-5 h-5 mb-2" style={{ color: 'var(--app-success-text)' }} />
              <div className="text-[11px] sm:text-xs text-[var(--app-text-muted)]">{t('analytics.kpiReleased')}</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1" style={{ color: 'var(--app-success-text)' }}>
                {fmtNum(totalConfirmedReleasedEps)}
              </div>
              <div className="text-[10px] sm:text-[11px] text-[var(--app-text-muted)] mt-0.5">
                {t('analytics.kpiReleasedSub', { count: fmtNum(unknownReleaseRows) })}
              </div>
            </div>
            <div className="app-inset border p-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-center">
              <Film className="w-5 h-5 mb-2" style={{ color: 'var(--app-status-done)' }} />
              <div className="text-[11px] sm:text-xs text-[var(--app-text-muted)]">{t('analytics.kpiWatched')}</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1" style={{ color: 'var(--app-status-done)' }}>
                {fmtNum(totalWatchedEps)}
              </div>
              <div className="text-[10px] sm:text-[11px] text-[var(--app-text-muted)] mt-0.5">{t('analytics.kpiWatchedSub')}</div>
            </div>
            <div className="app-inset border p-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-center">
              <Film className="w-5 h-5 mb-2" style={{ color: 'var(--app-warning-text)' }} />
              <div className="text-[11px] sm:text-xs text-[var(--app-text-muted)]">{t('analytics.kpiSpecials')}</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1" style={{ color: 'var(--app-warning-text)' }}>
                {fmtNum(watchedFilms + watchedSpecials)}
              </div>
              <div className="text-[10px] sm:text-[11px] text-[var(--app-text-muted)] mt-0.5">
                {t('analytics.kpiSpecialsSub', { films: fmtNum(watchedFilms), specials: fmtNum(watchedSpecials) })}
              </div>
            </div>
            <div className="app-inset border p-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-center">
              <Clock className="w-5 h-5 mb-2" style={{ color: 'var(--app-info-text)' }} />
              <div className="text-[11px] sm:text-xs text-[var(--app-text-muted)]">{t('analytics.kpiTime')}</div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums mt-1 text-[var(--app-text)]" dir="ltr">
                {fmtDuration(hours * 60 + mins)}
              </div>
              <div className="text-[10px] sm:text-[11px] font-mono tabular-nums mt-0.5" style={{ color: 'var(--app-info-text)' }}>
                {t('analytics.kpiDays', { days: fmtDec(Number(days) || 0, 1) })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
