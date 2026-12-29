import type { SeasonInfo } from './lib/seasons';

export type { SeasonInfo };

export type AnimeCategory =
  | 'action'
  | 'adventure'
  | 'comedy'
  | 'drama'
  | 'fantasy'
  | 'horror'
  | 'mecha'
  | 'music'
  | 'mystery'
  | 'psychological'
  | 'romance'
  | 'scifi'
  | 'slice_of_life'
  | 'sports'
  | 'supernatural'
  | 'thriller'
  | 'classic'
  | 'heavy'
  | 'watchlater'
  | 'misc'
  | 'secret'
  | (string & {});

export type AnimeStatus = 
  | 'done'
  | 'watching'
  | 'paused'
  | 'partial'
  | 'upcoming'
  | 'watchlater';

export interface NextReleaseInfo {
  type: string;
  title: string;
  date: string;
}

export type AnimeMetadataSource = 'Jikan' | 'AniList' | 'Kitsu';

export type AnimeSeasonSource = 'AniList' | 'Manual';

/** سجل تتبع مستقل لكل موسم/جزء أو فيلم مرتبط بالعمل. */
export interface AnimeSeasonProgress {
  key: string;
  anilistId: number | null;
  title: string;
  format: string | null;
  startDate: string | null;
  status: string | null;
  /** العدد الإجمالي المتوقع/المعلن لهذا الجزء، وليس عدد الحلقات التي شاهدها المستخدم. */
  episodes: number;
  /** عدد الحلقات التي صدرت حتى آخر فحص للمصدر؛ null يعني أن المصدر لا يوفّر رقماً موثوقاً. */
  releasedEpisodes: number | null;
  /** مدة الحلقة بالدقائق، أو مدة الفيلم كاملاً إذا كان هذا الصف فيلماً. */
  episodeMinutes?: number | null;
  /** عدد الحلقات التي شاهدها المستخدم من هذا الجزء تحديداً. */
  watchedEpisodes: number;
  /** هل يُحتسب هذا الجزء في إجمالي حلقات السلسلة؟ الأفلام والعروض الخاصة تستثنى افتراضياً. */
  includeInSeriesTotal: boolean;
  source: AnimeSeasonSource;
  siteUrl?: string | null;
  nextEpisode?: number | null;
  nextAiringAt?: number | null;
}

export interface AnimeSeason {
  id: string;
  title: string;
  episodes: number;
  watchedEps: number;
  airingStatus?: string;
  year?: number | null;
  format?: string | null;
  anilistId?: number | null;
}

export type NewAnime = Omit<AnimeItem, 'id'>;

export interface AnimeItem {
  id: number;
  name: string;
  nameEn: string;
  status: AnimeStatus;
  category: AnimeCategory;
  rating?: number | null;
  globalRating?: number | null;
  episodes: number;
  seasons?: AnimeSeason[];
  /** مدة الحلقة/الفيلم بالدقائق من المصدر عند توفرها؛ وإلا يستخدم التتبع تقديراً افتراضياً. */
  episodeMinutes?: number | null;
  /** إجمالي الحلقات التي صدرت حتى آخر فحص موثوق؛ قد يقل عن episodes أثناء العرض. */
  releasedEpisodes?: number | null;
  /** التقدم المفصل المحفوظ لكل موسم/جزء. */
  seasonProgress?: AnimeSeasonProgress[] | null;
  /** وقت آخر تدقيق تلقائي لأعداد الحلقات. */
  episodeAuditAt?: string | null;
  /** اسم المصدر البشري الذي أُخذ منه عدد الحلقات. */
  episodeAuditSourceLabel?: string | null;
  /** رابط المصدر الذي أُخذ منه عدد الحلقات. */
  episodeAuditSourceUrl?: string | null;
  /** تفسير مبسط لسبب العدد المصحح وحدود البيانات الحالية. */
  episodeAuditNote?: string | null;
  watchedEps: number;
  synopsis: string;
  episodeStopped?: string | null;
  nextRelease?: NextReleaseInfo | null;
  imageUrl?: string | null;
  malId?: number | null;
  /** النوع العام للعنوان من المصدر (مثل TV / MOVIE / OVA)، لاستخدامه في الحسابات. */
  mediaFormat?: string | null;
  /** مصدر البيانات الذي تم استيراد تفاصيل العمل منه، لمراجعتها عند الحاجة. */
  metadataSource?: AnimeMetadataSource | null;
  /** معرّف AniList بعد أول فحص ناجح للمواسم */
  anilistId?: number | null;
  /** آخر نتيجة لفحص المواسم الجديدة */
  seasonInfo?: SeasonInfo | null;
}

export interface CategoryMeta {
  hex: string;
  label: string;
  icon: string;
}

export interface StatusMeta {
  label: string;
  color: string;
  dot: string;
}

export interface ChatMessage {
  id: string;
  text: string;
  sender: 'user' | 'bot';
  timestamp: string;
  isThinking?: boolean;
}

export interface JikanAnimeResult {
  nameAr: string;
  source?: AnimeMetadataSource;
  format?: string | null;
  nameEn: string;
  episodes: number;
  /** مدة الحلقة أو الفيلم بالدقائق، إن وفّرها المصدر. */
  episodeMinutes?: number | null;
  synopsis: string;
  rating: number | null;
  imageUrl: string | null;
  malId: number | null;
  anilistId?: number | null;
  year?: number | null;
  genres?: string[];
  status?: string | null;
}
