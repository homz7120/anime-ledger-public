import React, { useState } from 'react';
import { AnimeItem } from '../types';
import { BarChart3, Clock, Copy, Check, Film, Tv } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface AnalyticsSectionProps {
  animeList: AnimeItem[];
}

export const AnalyticsSection: React.FC<AnalyticsSectionProps> = ({ animeList }) => {
  const { t } = useI18n();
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

    const fullPrompt = `أريدك أن تعمل كمحلل بيانات خبير في الأنمي. هذه هي مصفوفة بيانات أنمياتي بفرمتة JSON:\n\n\`\`\`json\n${jsonStr}\n\`\`\`\n\nأريد منك الإجابة على أي أسئلة أحتاجها بناءً على هذه القائمة وطباعة تقرير ذكي بالإيجابيات. هل أنت مستعد؟`;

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

  return (
    <section className="app-container py-5 sm:py-6">
      <div className="bg-slate-900/80 border border-purple-500/20 rounded-2xl p-4 sm:p-6 backdrop-blur-sm shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-900/20 pb-4 mb-5">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-purple-400" />
            <h2 className="text-base sm:text-lg font-semibold text-purple-300">
              {t('analytics.title')}
            </h2>
          </div>
          <button
            onClick={copyGeminiPrompt}
            className="touch-btn flex items-center justify-center gap-1.5 px-3 py-1.5 bg-purple-900/30 hover:bg-purple-800/40 border border-purple-500/30 text-purple-300 rounded-lg text-xs font-medium transition-all active:scale-95 cursor-pointer self-start sm:self-auto"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-purple-300" />}
            <span>{copied ? t('analytics.copied') : t('analytics.copy')}</span>
          </button>
        </div>

        <p className="mb-4 text-[11px] leading-relaxed text-slate-500">يُحسب المشاهَد من عدّاداتك الفعلية، وليس من الحالة «مكتمل». إجمالي الحلقات المخططة والصادرة مستقلان؛ الصفوف المجهولة لا تُملأ افتراضياً بـ12 حلقة. يستخدم الوقت مدة الحلقة/الفيلم من المصدر عند توفرها وإلا تقدير 23 دقيقة. يتضمن تقرير Gemini المنسوخ تفاصيل المواسم والمصادر وملاحظات التدقيق.</p>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
          {/* Status Percentages Breakdown */}
          <div className="space-y-3.5">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-emerald-400 font-medium">مكتمل بالكامل ({doneEps} حلقة)</span>
                <span className="font-mono tabular-nums text-slate-400">{donePct}%</span>
              </div>
              <div className="h-2 bg-slate-950 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all duration-500"
                  style={{ width: `${donePct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-amber-400 font-medium">قيد المتابعة ({watchingEps} حلقة)</span>
                <span className="font-mono tabular-nums text-slate-400">{watchPct}%</span>
              </div>
              <div className="h-2 bg-slate-950 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-500"
                  style={{ width: `${watchPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-rose-400 font-medium">متوقف / جزئي ({pausedEps} حلقة)</span>
                <span className="font-mono tabular-nums text-slate-400">{pausePct}%</span>
              </div>
              <div className="h-2 bg-slate-950 rounded-full overflow-hidden">
                <div
                  className="h-full bg-rose-400 transition-all duration-500"
                  style={{ width: `${pausePct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-blue-400 font-medium">مواسم قادمة ({upcomingEps} حلقة)</span>
                <span className="font-mono tabular-nums text-slate-400">{upPct}%</span>
              </div>
              <div className="h-2 bg-slate-950 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-400 transition-all duration-500"
                  style={{ width: `${upPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400 font-medium">غير مسجل كمشاهَد ({unwatchedEps.toLocaleString('ar-EG')} حلقة)</span>
                <span className="font-mono tabular-nums text-slate-400">{unwatchedPct}%</span>
              </div>
              <div className="h-2 bg-slate-950 rounded-full overflow-hidden">
                <div className="h-full bg-slate-600 transition-all duration-500" style={{ width: `${unwatchedPct}%` }} />
              </div>
            </div>
          </div>

          {/* Time & Episode Counter Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
            <div className="bg-slate-950/70 border border-slate-800 p-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-center">
              <Tv className="w-5 h-5 text-violet-400 mb-2" />
              <div className="text-[11px] sm:text-xs text-slate-400">الأعمال التي شاهدت منها حلقة واحدة على الأقل</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-violet-300 mt-1">{animeList.filter(a => (Number(a.watchedEps) || 0) > 0 || a.seasonProgress?.some(part => (Number(part.watchedEpisodes) || 0) > 0)).length.toLocaleString('ar-EG')}</div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5">عمل ضمن سجلّك الشخصي</div>
            </div>
            <div className="bg-slate-950/70 border border-slate-800 p-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-center">
              <Tv className="w-5 h-5 text-cyan-300 mb-2" />
              <div className="text-[11px] sm:text-xs text-slate-400">إجمالي الحلقات التلفزيونية المعروفة</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-cyan-200 mt-1">{totalExpectedEps.toLocaleString('ar-EG')}</div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5">{unknownEpisodeTotals.toLocaleString('ar-EG')} أجزاء/أعمال بلا إجمالي معروف</div>
            </div>
            <div className="bg-slate-950/70 border border-slate-800 p-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-center">
              <Check className="w-5 h-5 text-emerald-300 mb-2" />
              <div className="text-[11px] sm:text-xs text-slate-400">الحلقات المؤكد صدورها في المصادر</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-200 mt-1">{totalConfirmedReleasedEps.toLocaleString('ar-EG')}</div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5">{unknownReleaseRows.toLocaleString('ar-EG')} أجزاء/أعمال بلا عدّ إصدار موثوق</div>
            </div>
            <div className="bg-slate-950/70 border border-slate-800 p-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-center">
              <Film className="w-5 h-5 text-emerald-400 mb-2" />
              <div className="text-[11px] sm:text-xs text-slate-400">إجمالي الحلقات المشاهدة فعلياً</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
                {totalWatchedEps.toLocaleString('ar-EG')}
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5">حلقة مسجلة في التاريخ</div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 p-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-center">
              <Film className="w-5 h-5 text-amber-300 mb-2" />
              <div className="text-[11px] sm:text-xs text-slate-400">أفلام / حلقات خاصة مسجلة كمشاهدة</div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-amber-200 mt-1">{(watchedFilms + watchedSpecials).toLocaleString('ar-EG')}</div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5">{watchedFilms.toLocaleString('ar-EG')} أفلام · {watchedSpecials.toLocaleString('ar-EG')} حلقات خاصة/OVA</div>
            </div>
            <div className="bg-slate-950/70 border border-slate-800 p-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-center">
              <Clock className="w-5 h-5 text-sky-400 mb-2" />
              <div className="text-[11px] sm:text-xs text-slate-400">الوقت المستغرق في المشاهدة</div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-sky-400 mt-1">
                {hours.toLocaleString('ar-EG')} س و {mins} د
              </div>
              <div className="text-[10px] sm:text-[11px] text-sky-400/80 font-mono tabular-nums mt-0.5">
                (~{days} يوم مشاهدة متصل)
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
