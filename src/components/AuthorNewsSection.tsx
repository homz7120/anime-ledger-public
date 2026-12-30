import React, { useMemo, useState } from 'react';
import {
  Clock,
  ExternalLink,
  Loader2,
  Newspaper,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AuthorNewsItem, FollowedAuthor, MangaAuthorInfo, MangaItem, StaffSearchResult } from '../types';

interface AuthorNewsSectionProps {
  authors: FollowedAuthor[];
  newsItems: AuthorNewsItem[];
  mangaList: MangaItem[];
  loading: boolean;
  error: string | null;
  cachedAt: string | null;
  fromCache: boolean;
  onFollowAuthor: (input: {
    name_en: string;
    name_jp?: string | null;
    anilist_staff_id?: number | null;
    linked_manga_titles?: string[];
  }) => Promise<boolean>;
  onUnfollowAuthor: (id: string) => Promise<void>;
  onRefreshNews: () => Promise<void>;
  isAuthorFollowed: (author: Pick<MangaAuthorInfo, 'nameEn' | 'nameJp' | 'anilistStaffId'>) => boolean;
}

const SOURCE_STYLE: Record<AuthorNewsItem['source'], string> = {
  'Anime News Network': 'border-sky-500/35 bg-sky-950/50 text-sky-300',
  'Crunchyroll News': 'border-orange-500/35 bg-orange-950/50 text-orange-300',
  'Google News': 'border-emerald-500/35 bg-emerald-950/50 text-emerald-300',
};

async function searchStaffClient(query: string): Promise<StaffSearchResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  try {
    const res = await fetch(`/api/author-news/staff-search?q=${encodeURIComponent(q)}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.results) && data.results.length > 0) return data.results;
    }
  } catch {
    // Fallback to direct AniList GraphQL call
  }
  try {
    const gql = `query ($search: String) {
      Page(perPage: 6) {
        staff(search: $search) {
          id
          name { full native }
          image { medium }
          staffMedia(perPage: 3, type: MANGA, sort: POPULARITY_DESC) {
            nodes { title { english romaji } }
          }
        }
      }
    }`;
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: gql, variables: { search: q } }),
    });
    if (!res.ok) return [];
    const json = await res.json();
    const list: any[] = Array.isArray(json?.data?.Page?.staff) ? json.data.Page.staff : [];
    return list
      .filter(s => s?.id && s?.name?.full)
      .map(s => ({
        anilistStaffId: Number(s.id),
        nameEn: String(s.name.full).trim(),
        nameJp: typeof s.name.native === 'string' && s.name.native.trim() ? s.name.native.trim() : null,
        imageUrl: typeof s.image?.medium === 'string' ? s.image.medium : null,
        notableWorks: Array.isArray(s.staffMedia?.nodes)
          ? s.staffMedia.nodes
              .map((n: any) => n?.title?.english || n?.title?.romaji)
              .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
              .slice(0, 3)
          : [],
      }));
  } catch {
    return [];
  }
}

export const AuthorNewsSection: React.FC<AuthorNewsSectionProps> = ({
  authors,
  newsItems,
  mangaList,
  loading,
  error,
  cachedAt,
  fromCache,
  onFollowAuthor,
  onUnfollowAuthor,
  onRefreshNews,
  isAuthorFollowed,
}) => {
  const [nameEn, setNameEn] = useState('');
  const [nameJp, setNameJp] = useState('');
  const [selectedStaffId, setSelectedStaffId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [staffResults, setStaffResults] = useState<StaffSearchResult[]>([]);
  const [staffSearching, setStaffSearching] = useState(false);
  const [activeAuthorFilterId, setActiveAuthorFilterId] = useState<string>('all');

  // اقتراحات تلقائية من كتّاب المانجا الموجودة في قائمة المستخدم وغير المتابَعة بعد
  const mangaAuthorSuggestions = useMemo(() => {
    const map = new Map<string, { author: MangaAuthorInfo; titles: string[] }>();
    for (const manga of mangaList) {
      for (const a of manga.authors || []) {
        if (!a?.nameEn || isAuthorFollowed(a)) continue;
        const key = a.anilistStaffId ? `id:${a.anilistStaffId}` : `en:${a.nameEn.toLowerCase()}`;
        const existing = map.get(key);
        const title = manga.nameEn || manga.name;
        if (existing) {
          if (!existing.titles.includes(title)) existing.titles.push(title);
        } else {
          map.set(key, { author: a, titles: [title] });
        }
      }
    }
    return Array.from(map.values());
  }, [mangaList, isAuthorFollowed]);

  const handleStaffSearch = async () => {
    const query = (nameEn || nameJp).trim();
    if (query.length < 2) return;
    setStaffSearching(true);
    try {
      const results = await searchStaffClient(query);
      setStaffResults(results);
    } finally {
      setStaffSearching(false);
    }
  };

  const handleAddAuthor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameEn.trim() && !nameJp.trim()) return;
    setSubmitting(true);
    try {
      const ok = await onFollowAuthor({
        name_en: nameEn.trim() || nameJp.trim(),
        name_jp: nameJp.trim() || null,
        anilist_staff_id: selectedStaffId,
      });
      if (ok) {
        setNameEn('');
        setNameJp('');
        setSelectedStaffId(null);
        setStaffResults([]);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFollowAllSuggested = async () => {
    for (const s of mangaAuthorSuggestions) {
      await onFollowAuthor({
        name_en: s.author.nameEn,
        name_jp: s.author.nameJp ?? null,
        anilist_staff_id: s.author.anilistStaffId ?? null,
        linked_manga_titles: s.titles,
      });
    }
  };

  const filteredNews = useMemo(() => {
    if (activeAuthorFilterId === 'all') return newsItems;
    return newsItems.filter(item => item.matchedAuthors.some(m => m.id === activeAuthorFilterId));
  }, [newsItems, activeAuthorFilterId]);

  const formatNewsDate = (iso: string) => {
    if (!iso) return 'تاريخ غير محدد';
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return 'تاريخ غير محدد';
    return new Date(ms).toLocaleDateString('ar-AE', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <div className="app-container pt-5 pb-10 space-y-5">
      {/* Header & Add Author Card */}
      <section className="rounded-2xl border border-purple-500/25 bg-slate-900/60 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-purple-200">
              <Newspaper className="h-5 w-5 text-purple-400" />
              <span>متابعة الكتّاب وأخبار المانجا</span>
            </h2>
            <p className="mt-1 text-[11px] sm:text-xs text-slate-400 leading-relaxed">
              يجلب الأخبار من <strong>Anime News Network</strong> و<strong>Crunchyroll News</strong> و<strong>Google News (آخر 30 يوماً)</strong> مع فلترة صارمة لظهور الاسم الكامل للكاتب فقط، وكاش مزدوج 6 ساعات (متصفح + خادم).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {cachedAt && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950/70 px-2.5 py-1 text-[10px] text-slate-400">
                <Clock className="h-3 w-3 text-cyan-400" />
                <span>
                  آخر تحديث: {new Date(cachedAt).toLocaleTimeString('ar-AE', { hour: '2-digit', minute: '2-digit' })}
                  {fromCache ? ' (كاش)' : ''}
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={() => void onRefreshNews()}
              disabled={loading || authors.length === 0}
              className="touch-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-950/40 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/50 disabled:opacity-40 cursor-pointer"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span>تحديث الأخبار الآن</span>
            </button>
          </div>
        </div>

        {/* Add Author Form */}
        <form onSubmit={handleAddAuthor} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] text-slate-300">اسم الكاتب بالإنجليزية (Name EN)</label>
              <input
                type="text"
                value={nameEn}
                onChange={e => {
                  setNameEn(e.target.value);
                  setSelectedStaffId(null);
                }}
                placeholder="مثال: Eiichiro Oda أو Tatsuki Fujimoto"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-xs text-slate-100 placeholder-slate-500 focus:border-purple-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-300">الاسم باليابانية (اختياري — يقوّي دقة البحث)</label>
              <input
                type="text"
                value={nameJp}
                onChange={e => {
                  setNameJp(e.target.value);
                  setSelectedStaffId(null);
                }}
                placeholder="مثال: 尾田栄一郎 أو 藤本タツキ"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-xs text-slate-100 placeholder-slate-500 focus:border-purple-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleStaffSearch()}
              disabled={staffSearching || (nameEn.trim().length < 2 && nameJp.trim().length < 2)}
              className="touch-btn inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-950/40 px-3 py-1.5 text-[11px] font-medium text-indigo-200 hover:bg-indigo-900/50 disabled:opacity-40 cursor-pointer"
            >
              {staffSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              <span>بحث تلقائي عن الاسم الياباني عبر AniList</span>
            </button>
            <button
              type="submit"
              disabled={submitting || (!nameEn.trim() && !nameJp.trim())}
              className="touch-btn inline-flex items-center justify-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>إضافة للمتابعة</span>
            </button>
          </div>

          {staffResults.length > 0 && (
            <div className="border-t border-slate-800 pt-2.5 space-y-1.5">
              <div className="text-[10px] font-semibold text-indigo-300">اختر الكاتب لاستيراد الاسم الإنجليزي والياباني معاً:</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {staffResults.map(s => (
                  <button
                    key={s.anilistStaffId}
                    type="button"
                    onClick={() => {
                      setNameEn(s.nameEn);
                      setNameJp(s.nameJp || '');
                      setSelectedStaffId(s.anilistStaffId);
                      setStaffResults([]);
                    }}
                    className="flex items-center gap-2.5 rounded-lg border border-slate-800 bg-slate-900/90 p-2 text-right hover:border-purple-500/50 hover:bg-purple-950/20 cursor-pointer"
                  >
                    {s.imageUrl && (
                      <img src={s.imageUrl} alt={s.nameEn} width={32} height={40} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-10 w-8 rounded object-cover shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-slate-100">{s.nameEn}</div>
                      {s.nameJp && <div className="truncate text-[10px] text-slate-400">{s.nameJp}</div>}
                      {s.notableWorks.length > 0 && (
                        <div className="truncate text-[9px] text-purple-300">{s.notableWorks.join(' • ')}</div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>

        {/* Suggestions from User's Manga List */}
        {mangaAuthorSuggestions.length > 0 && (
          <div className="rounded-xl border border-amber-500/20 bg-amber-950/15 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-200">
                <Sparkles className="h-3.5 w-3.5" />
                <span>كتّاب من قائمة المانجا الخاصة بك ({mangaAuthorSuggestions.length})</span>
              </div>
              {mangaAuthorSuggestions.length > 1 && (
                <button
                  type="button"
                  onClick={() => void handleFollowAllSuggested()}
                  className="touch-chip rounded-lg border border-amber-500/30 bg-amber-950/50 px-2.5 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-900/60 cursor-pointer"
                >
                  متابعة الكل
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {mangaAuthorSuggestions.map((s, idx) => (
                <button
                  key={`${s.author.nameEn}-${idx}`}
                  type="button"
                  onClick={() =>
                    void onFollowAuthor({
                      name_en: s.author.nameEn,
                      name_jp: s.author.nameJp ?? null,
                      anilist_staff_id: s.author.anilistStaffId ?? null,
                      linked_manga_titles: s.titles,
                    })
                  }
                  className="touch-chip inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-slate-950/80 px-2.5 py-1 text-[11px] text-amber-100 hover:bg-amber-900/40 cursor-pointer"
                >
                  <UserPlus className="h-3 w-3 text-amber-400" />
                  <span>{s.author.nameEn}</span>
                  {s.author.nameJp && <span className="text-[10px] text-slate-400">({s.author.nameJp})</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Followed Authors Bar */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
            <Users className="h-3.5 w-3.5 text-purple-400" />
            <span>الكتّاب المتابَعون ({authors.length})</span>
          </div>
          {authors.length === 0 ? (
            <p className="text-xs text-slate-500 rounded-lg border border-dashed border-slate-800 p-3 text-center">
              لم تضف أي كاتب للمتابعة بعد. أضف كاتباً بالأعلى أو اضغط «تابع» من بطاقة أي مانجا في تبويب المانجا.
            </p>
          ) : (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar snap-x sm:flex-wrap pb-1">
              <button
                type="button"
                onClick={() => setActiveAuthorFilterId('all')}
                className={`touch-chip shrink-0 snap-start rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  activeAuthorFilterId === 'all'
                    ? 'bg-purple-600 text-white'
                    : 'border border-slate-700 bg-slate-950 text-slate-300 hover:text-white'
                }`}
              >
                جميع الأخبار ({newsItems.length})
              </button>
              {authors.map(author => {
                const active = activeAuthorFilterId === author.id;
                const count = newsItems.filter(n => n.matchedAuthors.some(m => m.id === author.id)).length;
                return (
                  <div
                    key={author.id}
                    className={`touch-chip shrink-0 snap-start inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${
                      active
                        ? 'border-purple-400 bg-purple-900/50 text-white'
                        : 'border-slate-700 bg-slate-950/80 text-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveAuthorFilterId(active ? 'all' : author.id)}
                      className="flex items-center gap-1 cursor-pointer"
                    >
                      <span className="font-semibold">{author.name_en}</span>
                      {author.name_jp && <span className="text-[10px] text-slate-400">({author.name_jp})</span>}
                      <span className="rounded-full bg-slate-800 px-1.5 text-[9px] font-mono tabular-nums text-slate-300">
                        {count}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (active) setActiveAuthorFilterId('all');
                        void onUnfollowAuthor(author.id);
                      }}
                      title="إلغاء متابعة هذا الكاتب"
                      aria-label={`إلغاء متابعة ${author.name_en}`}
                      className="rounded-full p-1 text-slate-500 hover:bg-rose-950/60 hover:text-rose-300 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* News Feed */}
      <section className="space-y-3">
        {loading && newsItems.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/40 p-10 text-xs text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-purple-400" />
            <span>جارٍ جلب وفلترة آخر أخبار الكتّاب من مصادر RSS النظيفة...</span>
          </div>
        ) : authors.length > 0 && filteredNews.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-10 text-center space-y-2">
            <Newspaper className="mx-auto h-8 w-8 text-slate-600" />
            <h3 className="text-sm font-bold text-slate-300">لا توجد أخبار مطابقة بالاسم الكامل حالياً</h3>
            <p className="text-[11px] text-slate-500">
              الفلترة الصارمة تستبعد أي مقال لا يحتوي على الاسم الكامل للكاتب (بالإنجليزي أو الياباني) لمنع الضوضاء. جرّب إضافة الاسم الياباني إن لم يكن مضافاً.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 min-[1720px]:grid-cols-4 gap-3 sm:gap-4">
            {filteredNews.map(item => (
              <article
                key={item.id}
                className="card-cv flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/55 p-4 hover:border-purple-500/40 transition"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                    <span className={`rounded-full border px-2 py-0.5 font-semibold ${SOURCE_STYLE[item.source]}`}>
                      {item.source}
                    </span>
                    <span className="font-mono text-slate-400">{formatNewsDate(item.publishedAt)}</span>
                  </div>
                  <h3 className="text-sm font-bold leading-snug text-slate-100" dir="auto">
                    {item.title}
                  </h3>
                  {item.snippet && (
                    <p className="text-[11px] leading-relaxed text-slate-400 line-clamp-3" dir="auto">
                      {item.snippet}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
                  <div className="flex flex-wrap gap-1">
                    {item.matchedAuthors.map(a => (
                      <span
                        key={a.id}
                        className="rounded bg-purple-950/60 border border-purple-500/30 px-2 py-0.5 text-[10px] font-medium text-purple-200"
                      >
                        ✍️ {a.name_en}
                      </span>
                    ))}
                  </div>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="touch-chip inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-950/30 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-900/50"
                  >
                    <span>قراءة الخبر</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
