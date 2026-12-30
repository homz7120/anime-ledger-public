import React from 'react';
import { JikanAnimeResult } from '../types';
import { ExternalLink, Globe, Loader2, Plus, Star, X } from 'lucide-react';

interface Props {
  query: string;
  results: JikanAnimeResult[];
  loading: boolean;
  error: string | null;
  onAdd: (item: JikanAnimeResult) => void;
  onClose?: () => void;
}

export const OnlineSearchResults: React.FC<Props> = ({ query, results, loading, error, onAdd, onClose }) => {
  if (!query) return null;
  return (
    <section className="app-container pb-3">
      <div className="space-y-3 rounded-2xl border border-cyan-500/30 bg-slate-900/75 p-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-cyan-300">
              <Globe className="h-4 w-4" /> قائمة البحث المعتمدة (AniList API)
            </h3>
            <p className="mt-1 text-[11px] text-slate-400">
              نتائج البحث عن «{query}» · AniList أولاً (يستورد المواسم تلقائياً عند الإضافة)، ثم Jikan (MAL)، ثم Kitsu.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <a
              href={`https://anilist.co/search/anime?search=${encodeURIComponent(query)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-cyan-400 hover:text-cyan-300"
            >
              AniList <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={`https://myanimelist.net/anime.php?q=${encodeURIComponent(query)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
            >
              MAL <ExternalLink className="h-3 w-3" />
            </a>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق نتائج البحث"
                className="touch-btn inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-950/70 p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        {loading ? (
          <div className="flex items-center gap-2 py-6 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-cyan-400" /> جارٍ البحث في AniList و MyAnimeList...
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-900/40 bg-rose-950/20 p-3 text-xs text-rose-200">{error}</div>
        ) : results.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-400">
            لم تظهر نتائج موثوقة. جرّب الاسم الإنجليزي أو الياباني، أو افتح البحث مباشرة في AniList.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 min-[1720px]:grid-cols-4 gap-3 sm:gap-4">
            {results.map((item, index) => (
              <article
                key={item.anilistId ?? item.malId ?? `${item.nameEn}-${index}`}
                className="flex min-w-0 gap-3 rounded-xl border border-slate-800 bg-slate-950/65 p-3 hover:border-cyan-500/40 transition-colors"
              >
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.nameEn}
                    width={64}
                    height={96}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-24 w-16 shrink-0 rounded-lg object-cover border border-slate-800"
                  />
                ) : (
                  <div className="flex h-24 w-16 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-[10px] text-slate-500">
                    لا توجد صورة
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-xs font-bold text-slate-100">{item.nameEn}</span>
                    {item.source && (
                      <span className="rounded bg-cyan-950/70 border border-cyan-500/30 px-1.5 py-0.5 text-[9px] font-semibold text-cyan-300">
                        {item.source}
                      </span>
                    )}
                    {item.format && (
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-300">
                        {item.format}
                      </span>
                    )}
                    {item.year && (
                      <span className="rounded bg-slate-800/70 px-1.5 py-0.5 text-[9px] font-mono text-slate-400">
                        {item.year}
                      </span>
                    )}
                  </div>
                  {item.nameAr && item.nameAr !== item.nameEn && (
                    <div className="mt-0.5 truncate text-[10px] text-slate-400">{item.nameAr}</div>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                    <span>{item.episodes > 0 ? `${item.episodes} حلقة` : 'الحلقات غير معروفة'}</span>
                    {item.episodeMinutes ? <span>· {item.episodeMinutes} د/حلقة</span> : null}
                    {item.rating !== null ? (
                      <span className="inline-flex items-center gap-0.5 text-amber-300 font-semibold tabular-nums">
                        <Star className="h-2.5 w-2.5 fill-amber-300" /> {item.rating.toFixed(1)}/10
                      </span>
                    ) : null}
                  </div>
                  {item.genres && item.genres.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {item.genres.map(g => (
                        <span key={g} className="rounded-full bg-purple-950/50 border border-purple-500/20 px-1.5 py-0.5 text-[9px] text-purple-200">
                          {g}
                        </span>
                      ))}
                    </div>
                  )}
                  {item.synopsis ? (
                    <p className="mt-1.5 line-clamp-2 text-[10px] leading-relaxed text-slate-500">{item.synopsis}</p>
                  ) : null}
                </div>
                <div className="flex flex-col items-end justify-between shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => onAdd(item)}
                    className="touch-btn inline-flex items-center justify-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-cyan-500 cursor-pointer transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" /> إضافة
                  </button>
                  {item.anilistId ? (
                    <a
                      href={`https://anilist.co/anime/${item.anilistId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[9px] text-slate-500 hover:text-cyan-300"
                    >
                      عرض المصدر ↗
                    </a>
                  ) : item.malId ? (
                    <a
                      href={`https://myanimelist.net/anime/${item.malId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[9px] text-slate-500 hover:text-cyan-300"
                    >
                      عرض المصدر ↗
                    </a>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
        <p className="text-[10px] text-slate-500">
          عند إضافة عمل من AniList، يتم جلب معرّف AniList وتفاصيل المواسم تلقائياً في الخلفية عند توفرها.
        </p>
      </div>
    </section>
  );
};
