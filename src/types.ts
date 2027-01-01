import type { SeasonInfo } from './lib/seasons';

export type { SeasonInfo };

export type KnownAnimeCategory =
  | 'classic'
  | 'heavy'
  | 'action'
  | 'romance'
  | 'psychological'
  | 'drama'
  | 'comedy'
  | 'fantasy'
  | 'scifi'
  | 'mystery'
  | 'thriller'
  | 'horror'
  | 'sports'
  | 'slice_of_life'
  | 'adventure'
  | 'supernatural'
  | 'mecha'
  | 'music'
  | 'watchlater'
  | 'misc'
  | 'secret';

export type AnimeCategory = KnownAnimeCategory | (string & {});

export type CategorySystem = 'legacy' | 'expanded';

export type LegacyAnimeCategory =
  | 'classic'
  | 'heavy'
  | 'action'
  | 'romance'
  | 'psychological'
  | 'misc'
  | 'watchlater'
  | 'secret';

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

export interface AniListTag {
  name: string;
  rank?: number | null;
  category?: string | null;
}

export interface AnimeItem {
  id: number;
  name: string;
  nameEn: string;
  status: AnimeStatus;
  category: AnimeCategory;
  /** تصنيف كلاسيكي اختياري محفوظ للنظام المحدود دون مسح التصنيف الموسّع. */
  legacyCategory?: LegacyAnimeCategory;
  /** قائمة التصنيفات الفرعية المنقّاة من AniList/Jikan لعرض الوسوم وتعدد التصنيفات. */
  genres?: string[];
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
  tags?: AniListTag[];
  status?: string | null;
}

export type AppSectionTab = 'anime' | 'manga' | 'authors';

export interface MangaAuthorInfo {
  nameEn: string;
  nameJp?: string | null;
  anilistStaffId?: number | null;
  role?: string | null;
}

export interface MangaItem {
  id: number;
  name: string;
  nameEn: string;
  nameJp?: string | null;
  status: AnimeStatus;
  category: AnimeCategory;
  rating?: number | null;
  globalRating?: number | null;
  chapters: number;
  readChapters: number;
  volumes?: number | null;
  synopsis: string;
  chapterStopped?: string | null;
  imageUrl?: string | null;
  malId?: number | null;
  anilistId?: number | null;
  mediaFormat?: string | null;
  publishingStatus?: string | null;
  authors?: MangaAuthorInfo[];
  metadataSource?: AnimeMetadataSource | null;
}

export type NewManga = Omit<MangaItem, 'id'>;

export interface MangaSearchResult {
  nameAr: string;
  nameEn: string;
  nameJp?: string | null;
  chapters: number;
  volumes?: number | null;
  synopsis: string;
  rating: number | null;
  imageUrl: string | null;
  malId: number | null;
  anilistId?: number | null;
  year?: number | null;
  genres?: string[];
  status?: string | null;
  format?: string | null;
  authors?: MangaAuthorInfo[];
  source?: AnimeMetadataSource;
}

export interface FollowedAuthor {
  id: string;
  name_en: string;
  name_jp: string | null;
  anilist_staff_id: number | null;
  linked_manga_titles?: string[];
  created_at: string;
}

export interface AuthorNewsItem {
  id: string;
  title: string;
  url: string;
  source: 'Anime News Network' | 'Crunchyroll News' | 'Google News';
  publishedAt: string;
  snippet: string;
  matchedAuthors: Array<{ id: string; name_en: string; name_jp: string | null }>;
}

export interface StaffSearchResult {
  anilistStaffId: number;
  nameEn: string;
  nameJp: string | null;
  imageUrl: string | null;
  notableWorks: string[];
}

export interface StremioIgnoredStore {
  /** أنميات جديدة رفض المستخدم اقتراح إضافتها (لن تُقترح مرة ثانية أبداً) */
  newAnilistIds: number[];
  newStremioIds: string[];
  /** تحديثات حلقات رفضها المستخدم: animeId -> آخر عدد حلقات متجاهَل (لا يُقترح مجدداً إلا إذا زاد عنه لاحقاً) */
  updatesByAnimeId: Record<string, number>;
}

export interface StremioManualLink {
  animeId: number;
  anilistId?: number | null;
  animeName?: string;
  seasonOffset?: number;
  updatedAt: string;
}

export interface UserPreferences {
  activeSection?: AppSectionTab;
  viewMode?: 'cards' | 'compact';
  sortBy?: 'default' | 'rating' | 'episodes' | 'name';
  mangaViewMode?: 'cards' | 'compact';
  mangaSortBy?: 'default' | 'rating' | 'chapters' | 'name';
  trackingCollapsed?: boolean;
  aiProvider?: 'local' | 'gemini';
  notificationsWanted?: boolean;
  categorySystem?: CategorySystem;
  multiCategoryEnabled?: boolean;
  language?: 'ar' | 'en';
  appearance?: Partial<{
    themePreset: 'midnight' | 'obsidian' | 'abyss' | 'emerald-night' | 'crimson-noir' | 'slate-light';
    accentColor: string | null;
    bgColor: string | null;
    surfaceColor: string | null;
    borderColor: string | null;
    contrast: 'normal' | 'high';
    cardDensity: 'compact' | 'comfortable' | 'spacious';
    gridColumns: 'auto' | '2' | '3' | '4';
    fontScale: 'sm' | 'md' | 'lg';
    reducedMotion: boolean;
    glassEffects: boolean;
  }>;
  experience?: Partial<{
    showGlobalRatings: boolean;
    showPersonalRatings: boolean;
    showGenrePills: boolean;
    hideSpoilers: boolean;
    blurSecretTitles: boolean;
    showAnalyticsSection: boolean;
    showPeakSection: boolean;
    confirmBeforeDelete: boolean;
  }>;
  aiConfig?: Partial<{
    mode: 'ai' | 'local';
    provider: 'gemini' | 'openai' | 'anthropic' | 'deepseek' | 'openrouter' | 'custom';
    model: string;
    customBaseUrl: string;
    customModel: string;
  }>;
}

export interface UserSyncState {
  schemaVersion: 1;
  deletedTitles: string[];
  pinnedAnimeIds: number[];
  pinnedMangaIds: number[];
  stremioIgnored: StremioIgnoredStore;
  stremioDismissedFingerprint: string | null;
  stremioManualLinks: Record<string, StremioManualLink>;
  contentFilterAllowlist: number[];
  contentFilterBlocklist: number[];
  lastSeasonCheckAt: string | null;
  preferences: UserPreferences;
  updatedAt: string;
}
