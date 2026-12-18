import React from 'react';
import { AnimeItem } from '../types';
import { Trophy, Star, Sparkles } from 'lucide-react';
import { PEAK_ITEMS } from '../data/constants';

interface PeakSectionProps {
  animeList: AnimeItem[];
}

export const PeakSection: React.FC<PeakSectionProps> = ({ animeList }) => {
  // 1. Filter all anime whose personal rating exceeds 9 (> 9)
  const highRatedAnime = animeList.filter(
    (anime) =>
      anime.rating !== null &&
      anime.rating !== undefined &&
      !isNaN(Number(anime.rating)) &&
      Number(anime.rating) > 9
  );

  // 2. Build a unified, deduplicated list
  const seenKeys = new Set<string>();
  const peakList: Array<{
    id?: number;
    name: string;
    nameEn?: string;
    rating?: number | null;
    category?: string;
    imageUrl?: string | null;
  }> = [];

  // Add high-rated anime from the ledger first
  for (const anime of highRatedAnime) {
    const key = (anime.nameEn || anime.name || '').toLowerCase().trim();
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      peakList.push({
        id: anime.id,
        name: anime.name,
        nameEn: anime.nameEn,
        rating: anime.rating,
        category: anime.category,
        imageUrl: anime.imageUrl,
      });
    }
  }

  // Also merge any baseline items from PEAK_ITEMS (e.g. Hunter x Hunter, Attack on Titan)
  for (const title of PEAK_ITEMS) {
    const key = title.toLowerCase().trim();
    if (!seenKeys.has(key)) {
      const matched = animeList.find((a) => {
        const en = (a.nameEn || '').toLowerCase();
        const ar = (a.name || '').toLowerCase();
        return en.includes(key) || ar.includes(key) || key.includes(en);
      });

      seenKeys.add(key);
      peakList.push({
        id: matched?.id,
        name: matched ? matched.name : title,
        nameEn: matched ? matched.nameEn : title,
        rating: matched?.rating ?? null,
        category: matched?.category,
        imageUrl: matched?.imageUrl ?? null,
      });
    }
  }

  // Sort by rating descending (highest rating first)
  peakList.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));

  if (peakList.length === 0) {
    return null;
  }

  return (
    <section className="px-4 sm:px-8 pb-8 max-w-7xl mx-auto">
      <div className="bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-purple-950/20 border border-amber-500/30 rounded-2xl p-5 shadow-lg backdrop-blur-sm">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-500/20 rounded-xl border border-amber-500/30 text-amber-400">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-amber-300 flex items-center gap-2">
                <span>قائمة الذروة (Peak List - تحف أسطورية)</span>
                <Sparkles className="w-4 h-4 text-amber-400 animate-pulse" />
              </h3>
              <p className="text-[11px] text-amber-400/70 mt-0.5">
                تُضاف تلقائياً جميع الأعمال التي يتجاوز تقييمها الشخصي 9.0 نجوم (★ &gt; 9.0)
              </p>
            </div>
          </div>

          <span className="text-xs font-mono font-bold text-amber-300 bg-amber-500/20 px-2.5 py-1 rounded-lg border border-amber-500/30 flex items-center gap-1.5">
            <span>🏆 {peakList.length} تحفة أسطورية</span>
          </span>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          {peakList.map((item, idx) => (
            <div
              key={`peak-${item.id || idx}-${item.nameEn || item.name}`}
              className="bg-slate-950/90 border border-amber-500/25 hover:border-amber-400/60 px-3.5 py-2 rounded-xl text-xs font-medium text-amber-200 shadow-md flex items-center gap-2.5 hover:bg-amber-950/25 transition-all duration-200 group"
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={item.name}
                  referrerPolicy="no-referrer"
                  className="w-6 h-7 object-cover rounded border border-amber-500/30 shrink-0"
                />
              ) : (
                <span className="text-amber-400 text-sm group-hover:scale-125 transition-transform">
                  ✦
                </span>
              )}

              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-100">{item.name}</span>
                {item.nameEn && item.nameEn !== item.name && (
                  <span className="text-slate-400 text-[11px] font-mono hidden md:inline">
                    ({item.nameEn})
                  </span>
                )}
              </div>

              {item.rating !== null && item.rating !== undefined && (
                <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-black text-amber-400 bg-amber-400/15 px-2 py-0.5 rounded-md border border-amber-400/30">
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

