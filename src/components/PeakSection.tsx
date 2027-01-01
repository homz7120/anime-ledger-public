import React, { useState } from 'react';
import { AnimeItem } from '../types';
import { Trophy, Star, Sparkles } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface PeakSectionProps {
  animeList: AnimeItem[];
}

export function selectPeakAnime(animeList: AnimeItem[]): AnimeItem[] {
  const seen = new Set<string>();
  return animeList
    .filter(anime =>
      anime.watchedEps > 0 &&
      Number(anime.rating) > 9 &&
      anime.status !== 'watchlater' &&
      anime.status !== 'upcoming' &&
      anime.category !== 'watchlater' &&
      anime.category !== 'secret'
    )
    .filter(anime => {
      const key = (anime.nameEn || anime.name).toLowerCase().trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => Number(b.rating) - Number(a.rating));
}

export const PeakSection: React.FC<PeakSectionProps> = ({ animeList }) => {
  const { t, fmtNum } = useI18n();
  const [failedImgs, setFailedImgs] = useState<Set<string>>(() => new Set());
  const peakList = selectPeakAnime(animeList);

  if (peakList.length === 0) {
    return null;
  }

  return (
    <section className="app-container pb-8">
      <div className="bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-purple-950/20 border border-amber-500/30 rounded-2xl p-4 sm:p-5 shadow-lg backdrop-blur-sm">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-500/20 rounded-xl border border-amber-500/30 text-amber-400">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-amber-300 flex items-center gap-2">
                <span>{t('peak.title')}</span>
                <Sparkles className="w-4 h-4 text-amber-400 animate-pulse" />
              </h3>
              <p className="text-[11px] text-amber-400/70 mt-0.5">
                {t('peak.subtitle')}
              </p>
            </div>
          </div>

          <span className="text-xs font-mono font-bold text-amber-300 bg-amber-500/20 px-2.5 py-1 rounded-lg border border-amber-500/30 flex items-center gap-1.5 tabular-nums">
            <span>🏆 {t('peak.count', { count: fmtNum(peakList.length) })}</span>
          </span>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          {peakList.map((item, idx) => (
            <div
              key={`peak-${item.id || idx}-${item.nameEn || item.name}`}
              className="bg-slate-950/90 border border-amber-500/25 hover:border-amber-400/60 px-3.5 py-2 rounded-xl text-xs font-medium text-amber-200 shadow-md flex items-center gap-2.5 hover:bg-amber-950/25 transition-all duration-200 group"
            >
              {item.imageUrl && !failedImgs.has(item.imageUrl) ? (
                <img
                  src={item.imageUrl}
                  alt={item.name}
                  width={24}
                  height={28}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => {
                    const url = item.imageUrl!;
                    setFailedImgs(prev => {
                      if (prev.has(url)) return prev;
                      const next = new Set(prev);
                      next.add(url);
                      return next;
                    });
                  }}
                  className="w-6 h-7 object-cover rounded border border-amber-500/30 shrink-0"
                />
              ) : (
                <span className="text-amber-400 text-sm group-hover:scale-125 transition-transform">
                  ✦
                </span>
              )}

              <div className="flex items-center gap-1.5">
                <span dir="auto" className="font-bold text-slate-100">{item.name}</span>
                {item.nameEn && item.nameEn !== item.name && (
                  <span dir="auto" className="text-slate-400 text-[11px] font-mono hidden md:inline">
                    ({item.nameEn})
                  </span>
                )}
              </div>

              {item.rating !== null && item.rating !== undefined && (
                <span dir="ltr" className="inline-flex items-center gap-0.5 text-[11px] font-mono font-black text-amber-400 bg-amber-400/15 px-2 py-0.5 rounded-md border border-amber-400/30 tabular-nums">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  {item.rating}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

