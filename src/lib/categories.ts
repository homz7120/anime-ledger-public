/**
 * محرك التصنيفات الموسّع والديناميكي (Pure, Zero-DOM) — قابل للاستخدام من الواجهة والخادم والاختبارات.
 */
import type {
  AniListTag,
  AnimeCategory,
  AnimeItem,
  CategoryMeta,
  CategorySystem,
  LegacyAnimeCategory,
} from '../types';
import {
  evaluateContentBlock,
  getBlockedAdultReason,
  isBlockedAdultContent,
  type ContentBlockDecision,
  type ContentBlockSeverity,
  type ContentFilterOverrides,
  type ContentTagInput,
} from './contentFilter';

export {
  evaluateContentBlock,
  getBlockedAdultReason,
  isBlockedAdultContent,
  type ContentBlockDecision,
  type ContentBlockSeverity,
  type ContentFilterOverrides,
};

export const CORE_CATEGORIES: readonly AnimeCategory[] = [
  'classic',
  'heavy',
  'action',
  'romance',
  'psychological',
];

export const EXPANDED_GENRE_CATEGORIES: readonly AnimeCategory[] = [
  'drama',
  'comedy',
  'fantasy',
  'sci-fi',
  'mystery',
  'thriller',
  'horror',
  'sports',
  'slice-of-life',
  'adventure',
  'supernatural',
  'mecha',
  'music',
  'mahou-shoujo',
];

export const SPECIAL_CATEGORIES: readonly AnimeCategory[] = [
  'watchlater',
  'misc',
  'secret',
];

export const LEGACY_ASSIGNABLE_CATEGORIES: readonly LegacyAnimeCategory[] = [
  'classic',
  'heavy',
  'action',
  'romance',
  'psychological',
  'misc',
];

export const LEGACY_CATEGORY_ORDER: readonly LegacyAnimeCategory[] = [
  'classic',
  'heavy',
  'action',
  'romance',
  'psychological',
  'misc',
  'watchlater',
  'secret',
];

const LEGACY_CATEGORY_SET = new Set<string>(LEGACY_CATEGORY_ORDER);
const LEGACY_ASSIGNABLE_SET = new Set<string>(LEGACY_ASSIGNABLE_CATEGORIES);

export const CATEGORY_ORDER: readonly AnimeCategory[] = [
  ...CORE_CATEGORIES,
  ...EXPANDED_GENRE_CATEGORIES,
  ...SPECIAL_CATEGORIES,
];

export const CATEGORY_COLORS: Record<string, CategoryMeta> = {
  // Core
  classic: { hex: '#7c5ce8', label: 'كلاسيكيات', icon: '★' },
  heavy: { hex: '#ff6b6b', label: 'عمالقة', icon: '⚡' },
  action: { hex: '#ffa94d', label: 'أكشن', icon: '⚔' },
  romance: { hex: '#ff8787', label: 'رومانسي', icon: '♡' },
  psychological: { hex: '#64b5f6', label: 'نفسي', icon: '⧗' },
  // Expanded AniList genres
  drama: { hex: '#e879f9', label: 'دراما', icon: '🎭' },
  comedy: { hex: '#facc15', label: 'كوميديا', icon: '😄' },
  fantasy: { hex: '#a78bfa', label: 'فانتازيا', icon: '✨' },
  'sci-fi': { hex: '#22d3ee', label: 'خيال علمي', icon: '🚀' },
  scifi: { hex: '#22d3ee', label: 'خيال علمي', icon: '🚀' },
  mystery: { hex: '#818cf8', label: 'غموض', icon: '🔎' },
  thriller: { hex: '#fb7185', label: 'إثارة وتشويق', icon: '🔥' },
  horror: { hex: '#ef4444', label: 'رعب', icon: '👁' },
  sports: { hex: '#34d399', label: 'رياضة', icon: '🏆' },
  'slice-of-life': { hex: '#4ade80', label: 'شريحة من الحياة', icon: '🍃' },
  slice_of_life: { hex: '#4ade80', label: 'شريحة من الحياة', icon: '🍃' },
  adventure: { hex: '#fb923c', label: 'مغامرات', icon: '🧭' },
  supernatural: { hex: '#c084fc', label: 'خارق للطبيعة', icon: '🌙' },
  mecha: { hex: '#38bdf8', label: 'ميكا', icon: '🤖' },
  music: { hex: '#f472b6', label: 'موسيقى', icon: '🎵' },
  'mahou-shoujo': { hex: '#f9a8d4', label: 'ماهو شوجو', icon: '🪄' },
  // Special
  watchlater: { hex: '#ff9f43', label: 'المشاهدة لاحقاً', icon: '⏳' },
  misc: { hex: '#4db8a8', label: 'متفرقات', icon: '◆' },
  secret: { hex: '#595959', label: 'طي الكتمان', icon: '🔒' },
};

const DYNAMIC_GENRE_LABELS: Record<string, string> = {
  historical: 'تاريخي',
  military: 'عسكري',
  school: 'مدرسي',
  cyberpunk: 'سايبربانك',
  isekai: 'إيسيكاي',
  detective: 'تحري',
  crime: 'جريمة',
  'martial-arts': 'فنون قتالية',
  samurai: 'ساموراي',
  space: 'فضاء',
  vampire: 'مصاصو دماء',
  parody: 'ساخر',
  gourmet: 'طهي',
  seinen: 'سينين',
  shounen: 'شونين',
  shoujo: 'شوجو',
  josei: 'جوسي',
  'avant-garde': 'تجريبي',
};

const DYNAMIC_PALETTE = [
  '#38bdf8',
  '#a78bfa',
  '#34d399',
  '#fbbf24',
  '#f472b6',
  '#2dd4bf',
  '#818cf8',
  '#fb923c',
  '#c084fc',
  '#4ade80',
];

const IGNORED_GENRES = new Set([
  'award-winning',
  'ecchi',
  'hentai',
  'erotica',
  'boys-love',
  'girls-love',
  'shounen-ai',
  'shoujo-ai',
]);

const KNOWN_CATEGORY_SET = new Set<string>(CATEGORY_ORDER);
const SPECIAL_CATEGORY_SET = new Set<string>(SPECIAL_CATEGORIES);

const SLUG_ALIASES: Record<string, string> = {
  'science-fiction': 'sci-fi',
  'sci fi': 'sci-fi',
  scifi: 'sci-fi',
  'slice of life': 'slice-of-life',
  slice_of_life: 'slice-of-life',
  sliceoflife: 'slice-of-life',
  'mahou shoujo': 'mahou-shoujo',
  'magical-girl': 'mahou-shoujo',
  'magical-girls': 'mahou-shoujo',
  suspense: 'thriller',
  'martial arts': 'martial-arts',
  'avant garde': 'avant-garde',
};

const TOP_TAG_WEIGHTS = [1.0, 0.5, 0.25];
const PROTECTED_PRIMARY_GENRES = new Set<string>([
  'sports',
  'mecha',
  'romance',
  'psychological',
  'mahou-shoujo',
  'music',
  'mystery',
  'sci-fi',
]);
const TONE_SECONDARY_GENRES = new Set<string>(['drama', 'comedy', 'slice-of-life']);
const SETTING_BACKDROP_GENRES = new Set<string>(['fantasy', 'adventure', 'supernatural']);

export function normalizeCategorySlug(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[_/]+/g, '-')
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (SLUG_ALIASES[cleaned]) return SLUG_ALIASES[cleaned];
  const hyphenated = cleaned.replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return SLUG_ALIASES[hyphenated] || hyphenated;
}

export function isValidStoredCategory(val: unknown): val is AnimeCategory {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (KNOWN_CATEGORY_SET.has(trimmed)) return true;
  const slug = normalizeCategorySlug(trimmed);
  return Boolean(slug && slug.length >= 2 && slug.length <= 40 && /^[a-z0-9-]+$/.test(slug));
}

export function isAssignableCategory(val: unknown): val is AnimeCategory {
  if (!isValidStoredCategory(val)) return false;
  const slug = normalizeCategorySlug(val);
  return Boolean(slug && !SPECIAL_CATEGORY_SET.has(slug) && !IGNORED_GENRES.has(slug));
}

function deterministicHex(slug: string): string {
  let hash = 0;
  for (let i = 0; i < slug.length; i++) {
    hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  }
  return DYNAMIC_PALETTE[hash % DYNAMIC_PALETTE.length];
}

function formatFallbackLabel(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function getCategoryMeta(category: string | null | undefined): CategoryMeta {
  const raw = String(category || '').trim();
  if (raw && CATEGORY_COLORS[raw]) return CATEGORY_COLORS[raw];

  const slug = normalizeCategorySlug(raw);
  if (slug && CATEGORY_COLORS[slug]) return CATEGORY_COLORS[slug];

  if (slug && DYNAMIC_GENRE_LABELS[slug]) {
    return {
      hex: deterministicHex(slug),
      label: DYNAMIC_GENRE_LABELS[slug],
      icon: '◈',
    };
  }

  if (slug) {
    return {
      hex: deterministicHex(slug),
      label: formatFallbackLabel(slug),
      icon: '◈',
    };
  }

  return CATEGORY_COLORS.misc;
}

export function mapCategoryToLegacy(
  category: string | null | undefined,
  genres?: string[] | null
): LegacyAnimeCategory {
  const slug = normalizeCategorySlug(category || 'misc') || 'misc';
  if (LEGACY_CATEGORY_SET.has(slug)) return slug as LegacyAnimeCategory;
  if (IGNORED_GENRES.has(slug)) return 'misc';

  if (
    slug === 'sci-fi' ||
    slug === 'mecha' ||
    slug === 'sports' ||
    slug === 'fantasy' ||
    slug === 'adventure' ||
    slug === 'supernatural' ||
    slug === 'martial-arts' ||
    slug === 'samurai' ||
    slug === 'military' ||
    slug === 'cyberpunk' ||
    slug === 'isekai' ||
    slug === 'space' ||
    slug === 'shounen'
  ) {
    return 'action';
  }

  if (
    slug === 'mystery' ||
    slug === 'thriller' ||
    slug === 'horror' ||
    slug === 'detective' ||
    slug === 'crime' ||
    slug === 'avant-garde' ||
    slug === 'seinen'
  ) {
    return 'psychological';
  }

  if (slug === 'drama' || slug === 'comedy' || slug === 'slice-of-life') {
    const cleanGenres = normalizeAnimeGenres(genres);
    if (cleanGenres.includes('romance')) return 'romance';
    if (
      slug === 'drama' &&
      cleanGenres.some(g =>
        g === 'psychological' || g === 'mystery' || g === 'thriller' || g === 'horror'
      )
    ) {
      return 'psychological';
    }
    if (cleanGenres.includes('action')) return 'action';
    return 'misc';
  }

  return 'misc';
}

function coerceLegacyAssignable(cat: string | null | undefined, genres?: string[] | null): LegacyAnimeCategory {
  const mapped = mapCategoryToLegacy(cat, genres);
  return mapped === 'watchlater' || mapped === 'secret' ? 'misc' : mapped;
}

export function getEffectiveDisplayCategory(
  item: Pick<AnimeItem, 'category' | 'legacyCategory' | 'genres'>,
  categorySystem: CategorySystem = 'expanded'
): AnimeCategory {
  const primary = normalizeCategorySlug(item.category || 'misc') || 'misc';
  if (primary === 'secret') return 'secret';
  if (categorySystem !== 'legacy') return item.category || 'misc';
  if (item.legacyCategory) {
    const savedLegacy = normalizeCategorySlug(item.legacyCategory);
    if (savedLegacy && LEGACY_CATEGORY_SET.has(savedLegacy) && savedLegacy !== 'secret') {
      return savedLegacy as LegacyAnimeCategory;
    }
  }
  return mapCategoryToLegacy(item.category, item.genres);
}

export function getAssignableCategoryList(
  extraFromItems?: Array<string | null | undefined>,
  categorySystem: CategorySystem = 'expanded'
): AnimeCategory[] {
  if (categorySystem === 'legacy') {
    return [...LEGACY_ASSIGNABLE_CATEGORIES];
  }
  const out: AnimeCategory[] = [...CORE_CATEGORIES, ...EXPANDED_GENRE_CATEGORIES];
  const seen = new Set<string>(out);
  if (extraFromItems && extraFromItems.length > 0) {
    const extras: string[] = [];
    for (const raw of extraFromItems) {
      if (!raw) continue;
      const slug = normalizeCategorySlug(raw);
      if (!slug || seen.has(slug) || SPECIAL_CATEGORY_SET.has(slug) || IGNORED_GENRES.has(slug)) continue;
      seen.add(slug);
      extras.push(slug);
    }
    extras.sort((a, b) => a.localeCompare(b));
    out.push(...extras);
  }
  return out;
}

/** تحويل نص التصنيف (عربي/إنجليزي/slug) إلى معرّف التصنيف المناسب. */
export function parseCategory(raw: string, fallback: AnimeCategory = 'misc'): AnimeCategory {
  const c = String(raw || '').toLowerCase().trim();
  if (!c) return fallback;

  const slug = normalizeCategorySlug(c);
  if (slug && KNOWN_CATEGORY_SET.has(slug)) return slug;
  if (slug && DYNAMIC_GENRE_LABELS[slug]) return slug;

  if (c.includes('secret') || c.includes('كتمان') || c.includes('سري')) return 'secret';
  if (c.includes('watchlater') || c.includes('لاحق') || c.includes('انتظار')) return 'watchlater';
  if (c.includes('misc') || c.includes('متفرق') || c.includes('متنوع')) return 'misc';

  if (c.includes('mahou') || c.includes('ماهو شوجو') || c.includes('فتيات سحريات')) return 'mahou-shoujo';
  if (c.includes('slice of life') || c.includes('slice-of-life') || c.includes('slice_of_life') || c.includes('شريحة من الحياة') || c.includes('حياة يومية')) {
    return 'slice-of-life';
  }
  if (c.includes('sci-fi') || c.includes('sci fi') || c.includes('scifi') || c.includes('science fiction') || c.includes('خيال علمي')) {
    return 'sci-fi';
  }
  if (c.includes('supernatural') || c.includes('خارق للطبيعة') || c.includes('خارق')) return 'supernatural';
  if (c.includes('psychological') || c.includes('نفسي')) return 'psychological';
  if (c.includes('mystery') || c.includes('غموض')) return 'mystery';
  if (c.includes('thriller') || c.includes('suspense') || c.includes('تشويق') || c.includes('إثارة') || c.includes('اثارة')) {
    return 'thriller';
  }
  if (c.includes('horror') || c.includes('رعب')) return 'horror';
  if (c.includes('sports') || c.includes('رياضة') || c.includes('رياضي')) return 'sports';
  if (c.includes('mecha') || c.includes('ميكا')) return 'mecha';
  if (c.includes('music') || c.includes('موسيقى') || c.includes('موسيقي')) return 'music';
  if (c.includes('fantasy') || c.includes('فانتازيا') || c.includes('خيال')) return 'fantasy';
  if (c.includes('comedy') || c.includes('كوميديا') || c.includes('كوميدي')) return 'comedy';
  if (c.includes('romance') || c.includes('رومانسي') || c.includes('رومانسية') || c.includes('حب')) return 'romance';
  if (c.includes('adventure') || c.includes('مغامرات') || c.includes('مغامرة')) return 'adventure';
  if (c.includes('classic') || c.includes('كلاسيك')) return 'classic';
  if (c.includes('heavy') || c.includes('عمالقة') || c.includes('ثقيل')) return 'heavy';
  if (c.includes('drama') || c.includes('دراما')) return 'drama';
  if (c.includes('action') || c.includes('أكشن') || c.includes('اكشن') || c.includes('قتال')) return 'action';

  return fallback;
}

/** استنتاج التصنيف من كلمات دلالية عامة في العنوان/الوصف فقط (بدون أي عناوين شخصية ثابتة). */
export function inferCategoryFromText(
  text: string,
  fallback: AnimeCategory = 'misc',
  categorySystem: CategorySystem = 'expanded'
): AnimeCategory {
  const resolveResult = (candidate: AnimeCategory): AnimeCategory =>
    categorySystem === 'legacy' ? coerceLegacyAssignable(candidate) : candidate;

  const t = String(text || '').toLowerCase();
  if (!t.trim()) return resolveResult(fallback);

  if (/romantic comedy|rom-?com|love story|falling in love|unrequited love|\bromance\b|رومانسي|رومانسية|حب/.test(t)) {
    return resolveResult('romance');
  }
  if (/\bsports?\b|basketball|volleyball|boxing|soccer|football|baseball|tennis|racing|رياضة|رياضي|كرة/.test(t)) {
    return resolveResult('sports');
  }
  if (/\bmecha\b|giant robot|mobile suit|ميكا/.test(t)) {
    return resolveResult('mecha');
  }
  if (/mahou shoujo|magical girl|ماهو شوجو/.test(t)) {
    return resolveResult('mahou-shoujo');
  }
  if (/\bmusic\b|\bband\b|guitar|piano|\bidol\b|موسيقى|موسيقي/.test(t)) {
    return resolveResult('music');
  }
  if (/psychological|mind game|mind-game|manipulation|نفسي/.test(t)) {
    return resolveResult('psychological');
  }
  if (/\bhorror\b|\bghost\b|haunted|zombie|macabre|رعب/.test(t)) {
    return resolveResult('horror');
  }
  if (/thriller|suspense|time loop|survival game|تشويق|إثارة|اثارة/.test(t)) {
    return resolveResult('thriller');
  }
  if (/\bmystery\b|detective|investigation|غموض|تحقيق|جريمة/.test(t)) {
    return resolveResult('mystery');
  }
  if (/sci-?fi|science fiction|cyberpunk|time travel|android|spaceship|خيال علمي|سايبربانك/.test(t)) {
    return resolveResult('sci-fi');
  }
  if (/slice of life|daily life|everyday life|شريحة من الحياة|حياة يومية/.test(t)) {
    return resolveResult('slice-of-life');
  }
  if (/\bcomedy\b|hilarious|slapstick|parody|كوميديا|كوميدي/.test(t)) {
    return resolveResult('comedy');
  }
  if (/\bfantasy\b|\bmagic\b|wizard|witch|dragon|isekai|dungeon|فانتازيا|سحر/.test(t)) {
    return resolveResult('fantasy');
  }
  if (/\bdrama\b|coming of age|coming-of-age|emotional|\bgrief\b|tragedy|دراما/.test(t)) {
    return resolveResult('drama');
  }
  if (/supernatural|yokai|spirits|exorcist|خارق للطبيعة/.test(t)) {
    return resolveResult('supernatural');
  }
  if (/\badventure\b|expedition|voyage|مغامرات|مغامرة/.test(t)) {
    return resolveResult('adventure');
  }
  if (/\baction\b|\bbattle\b|martial arts|ninja|samurai|assassin|fighting|shounen|أكشن|اكشن|قتال/.test(t)) {
    return resolveResult('action');
  }
  if (/\bclassic\b|كلاسيك|كلاسيكيات/.test(t)) {
    return resolveResult('classic');
  }

  return resolveResult(fallback);
}

export interface InferCategoryHints {
  title?: string | null;
  synopsis?: string | null;
  year?: number | null;
  tags?: ContentTagInput[] | null;
  fallback?: AnimeCategory;
  categorySystem?: CategorySystem;
}

/**
 * تنقية وتوحيد مصفوفة التصنيفات الفرعية (slugs) لتخزينها وعرضها أسفل العنوان
 * مع استبعاد الوسوم المحظورة/غير العرضية وتحديد حد أقصى 8 تصنيفات.
 */
export function normalizeAnimeGenres(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const label =
      typeof entry === 'string'
        ? entry
        : entry && typeof entry === 'object' && typeof (entry as { name?: unknown }).name === 'string'
          ? (entry as { name: string }).name
          : '';
    const slug = normalizeCategorySlug(label);
    if (!slug || IGNORED_GENRES.has(slug) || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
    if (out.length >= 8) break;
  }
  return out;
}

export type CategoryFilterableItem = Pick<AnimeItem, 'category' | 'legacyCategory' | 'genres'> & {
  tags?: ContentTagInput[] | null;
};

export type CategoryCountableItem = CategoryFilterableItem & {
  status?: AnimeItem['status'];
};

function extractCategoriesFromTags(rawTags: ContentTagInput[] | null | undefined): string[] {
  if (!Array.isArray(rawTags) || rawTags.length === 0) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const addSlug = (raw: string) => {
    const slug = normalizeCategorySlug(raw);
    if (!slug || seen.has(slug) || !isAssignableCategory(slug) || slug === 'classic' || slug === 'heavy') {
      return;
    }
    seen.add(slug);
    out.push(slug);
  };

  for (const rawTag of rawTags) {
    const tag: AniListTag | null =
      typeof rawTag === 'string'
        ? rawTag.trim()
          ? { name: rawTag.trim(), rank: null, category: null }
          : null
        : rawTag && typeof rawTag === 'object' && typeof rawTag.name === 'string' && rawTag.name.trim()
          ? {
              name: rawTag.name.trim(),
              rank: typeof rawTag.rank === 'number' && Number.isFinite(rawTag.rank) ? rawTag.rank : null,
              category: typeof rawTag.category === 'string' ? rawTag.category : null,
            }
          : null;
    if (!tag) continue;
    if (typeof tag.rank === 'number' && tag.rank < 35) continue;
    if (String(tag.category || '').toLowerCase().trim() === 'sexual content') continue;
    const directSlug = normalizeCategorySlug(tag.name);
    if (directSlug && IGNORED_GENRES.has(directSlug)) continue;
    if (directSlug && KNOWN_CATEGORY_SET.has(directSlug)) {
      addSlug(directSlug);
    }
    for (const match of mapTagToCandidateCategories(tag)) {
      addSlug(match.category);
    }
  }
  return out;
}

export function getMatchingCategoriesForItem(
  item: CategoryFilterableItem,
  multiCategoryEnabled: boolean = true,
  categorySystem: CategorySystem = 'expanded'
): string[] {
  const rawPrimary = normalizeCategorySlug(item.category || 'misc') || 'misc';
  if (rawPrimary === 'secret') return ['secret'];
  const primary = IGNORED_GENRES.has(rawPrimary) ? 'misc' : rawPrimary;

  const out: string[] = [];
  const seen = new Set<string>();
  const add = (cat: string) => {
    const slug = normalizeCategorySlug(cat);
    if (!slug || seen.has(slug) || IGNORED_GENRES.has(slug)) return;
    seen.add(slug);
    out.push(slug);
  };

  if (categorySystem === 'legacy') {
    const effectiveLegacy = getEffectiveDisplayCategory(item, 'legacy');
    add(effectiveLegacy);
    if (!multiCategoryEnabled) return out;
    const cleanGenres = normalizeAnimeGenres(item.genres);
    const tagCats = extractCategoriesFromTags(item.tags);
    for (const slug of [...cleanGenres, ...tagCats]) {
      if (!isAssignableCategory(slug) || slug === 'classic' || slug === 'heavy') continue;
      const mapped = mapCategoryToLegacy(slug, cleanGenres);
      if (mapped === 'secret' || mapped === 'watchlater' || mapped === 'classic' || mapped === 'heavy') continue;
      add(mapped);
    }
    return out;
  }

  add(primary);
  if (!multiCategoryEnabled) return out;
  const cleanGenres = normalizeAnimeGenres(item.genres);
  const tagCats = extractCategoriesFromTags(item.tags);
  for (const slug of [...cleanGenres, ...tagCats]) {
    if (!isAssignableCategory(slug) || slug === 'classic' || slug === 'heavy') continue;
    add(slug);
  }
  return out;
}

/**
 * مطابقة عنصر مع تبويب التصنيف المختار:
 * - في الوضع الأساسي (false): مطابقة حصرية مع التصنيف الأساسي فقط.
 * - في الوضع المتعدد (true، افتراضي): مطابقة مع التصنيف الأساسي وكل التصنيفات المستنتجة من genres/tags
 *   في وضعي expanded و legacy (مع تحويل كل تصنيف إلى legacy دون تكرار داخل نفس التبويب)
 *   ودون تسريب أعمال «طي الكتمان» أو عرض تصنيفات محظورة/غير قابلة للتعيين.
 */
export function matchesCategoryFilter(
  item: CategoryFilterableItem,
  selectedCategory: AnimeCategory | 'all',
  multiCategoryEnabled: boolean = true,
  categorySystem: CategorySystem = 'expanded'
): boolean {
  if (selectedCategory === 'all') return true;
  const primary = normalizeCategorySlug(item.category || 'misc') || 'misc';
  const target = normalizeCategorySlug(selectedCategory) || String(selectedCategory || '').trim();
  if (!target || IGNORED_GENRES.has(target)) return false;
  if (primary === 'secret') return target === 'secret';
  if (target === 'secret') return false;
  if (categorySystem === 'legacy' && !LEGACY_CATEGORY_SET.has(target)) return false;
  return getMatchingCategoriesForItem(item, multiCategoryEnabled, categorySystem).includes(target);
}

export function computeCategoryTabCounts(
  items: readonly CategoryCountableItem[],
  multiCategoryEnabled: boolean = true,
  categorySystem: CategorySystem = 'expanded'
): Record<string, number> {
  const counts: Record<string, number> = { watchlater: 0 };
  for (const item of items) {
    const primarySlug = normalizeCategorySlug(item.category || 'misc') || 'misc';
    if (primarySlug === 'secret') {
      counts.secret = (counts.secret ?? 0) + 1;
      continue;
    }
    const isPlanToWatch =
      item.status === 'watchlater' || item.status === 'upcoming' || primarySlug === 'watchlater';
    if (isPlanToWatch) {
      counts.watchlater = (counts.watchlater ?? 0) + 1;
    }
    const matched = getMatchingCategoriesForItem(item, multiCategoryEnabled, categorySystem);
    for (const cat of matched) {
      if (cat === 'watchlater' || cat === 'secret' || IGNORED_GENRES.has(cat)) continue;
      counts[cat] = (counts[cat] ?? 0) + 1;
    }
  }
  return counts;
}

function pickCategoryByPriority(
  genreSet: Set<string>,
  normalized: string[],
  fallback: AnimeCategory
): AnimeCategory {
  if (genreSet.has('sports')) return 'sports';
  if (genreSet.has('mecha')) return 'mecha';

  const isLightRomCom =
    genreSet.has('romance') &&
    genreSet.has('comedy') &&
    !genreSet.has('psychological') &&
    !genreSet.has('horror') &&
    !genreSet.has('thriller');
  if (isLightRomCom) return 'romance';

  if (genreSet.has('psychological')) return 'psychological';

  if (
    genreSet.has('romance') &&
    !genreSet.has('action') &&
    !genreSet.has('horror') &&
    !genreSet.has('thriller')
  ) {
    return 'romance';
  }

  if (genreSet.has('mahou-shoujo') && !genreSet.has('horror') && !genreSet.has('thriller')) {
    return 'mahou-shoujo';
  }
  if (genreSet.has('music') && !genreSet.has('action')) return 'music';

  if (genreSet.has('action')) return 'action';

  if (genreSet.has('horror')) return 'horror';
  if (genreSet.has('thriller')) return 'thriller';
  if (genreSet.has('mystery')) return 'mystery';
  if (genreSet.has('sci-fi')) return 'sci-fi';

  if (genreSet.has('drama') && genreSet.has('slice-of-life') && !genreSet.has('adventure')) {
    return 'drama';
  }

  if (genreSet.has('fantasy')) return 'fantasy';
  if (genreSet.has('drama')) return 'drama';
  if (genreSet.has('slice-of-life')) return 'slice-of-life';
  if (genreSet.has('comedy')) return 'comedy';
  if (genreSet.has('supernatural')) return 'supernatural';
  if (genreSet.has('adventure')) return 'adventure';

  return normalized[0] || fallback;
}

const IGNORED_TAG_CATEGORIES = new Set([
  'demographic',
  'technical',
  'sexual content',
  'cast-traits',
  'cast-main cast',
]);

function mapTagToCandidateCategories(
  tag: AniListTag
): Array<{ category: AnimeCategory; weightMultiplier: number }> {
  const catLower = String(tag.category || '').toLowerCase().trim();
  if (catLower && IGNORED_TAG_CATEGORIES.has(catLower)) return [];

  const nameLower = String(tag.name || '').toLowerCase().trim();
  if (!nameLower) return [];

  const explicitMatches = new Set<AnimeCategory>();
  if (/psychological|mind games?|existential|philosophy|conspiracy|revenge|bullying|suicide/.test(nameLower)) {
    explicitMatches.add('psychological');
  }
  if (/detective|mystery|crime|whodunit|forensics|murder|espionage/.test(nameLower)) {
    explicitMatches.add('mystery');
  }
  if (/survival|death game|time loop|battle royale|psychological thriller|thriller|suspense/.test(nameLower)) {
    explicitMatches.add('thriller');
  }
  if (/\bgore\b|zombie|body horror|cosmic horror|vampire|\bhorror\b/.test(nameLower)) {
    explicitMatches.add('horror');
  }
  if (/martial arts|swordplay|spearplay|\bguns\b|super power|superhero|\bninja\b|samurai|assassins?|shou?nen battle|fighting|\baction\b|kaiju|espers?|bounty hunter|\bgangs\b|delinquents/.test(nameLower)) {
    explicitMatches.add('action');
  }
  if (/cyberpunk|time manipulation|\bspace\b|robots?|artificial intelligence|dystopian|virtual world|post-apocalyptic|sci-fi/.test(nameLower)) {
    explicitMatches.add('sci-fi');
  }
  if (/super robot|real robot|\bmecha\b|piloted robot|giant robot/.test(nameLower)) {
    explicitMatches.add('mecha');
  }
  if (/love triangle|school romance|unrequited love|marriage|cohabitation|romcom|romantic comedy|female harem|male harem|gyaru|tsundere|kuudere|matchmaking|\bdating\b|\bromance\b/.test(nameLower)) {
    explicitMatches.add('romance');
  }
  if (/parody|slapstick|surreal comedy|satire|\bgag\b|\bcomedy\b/.test(nameLower)) {
    explicitMatches.add('comedy');
  }
  if (/\bmelodrama\b|\bgrief\b|\btearjerker\b|\bdrama\b/.test(nameLower)) {
    explicitMatches.add('drama');
  }
  if (/\bmagic\b|isekai|dungeon|dragons?|\belf\b|mythology|demons?|\bwitch\b|sword & sorcery|fairy tale|\bfantasy\b/.test(nameLower)) {
    explicitMatches.add('fantasy');
  }
  if (/iyashikei|cute girls doing cute things|farming|camping|everyday life|slice of life/.test(nameLower)) {
    explicitMatches.add('slice-of-life');
  }
  if (/\btravel\b|pirates?|treasure|exploration|dungeon|\badventure\b/.test(nameLower)) {
    explicitMatches.add('adventure');
  }
  if (/youkai|yokai|ghosts?|spirits?|exorcism|urban fantasy|afterlife|curses?|occult|supernatural/.test(nameLower)) {
    explicitMatches.add('supernatural');
  }
  if (/basketball|volleyball|football|soccer|boxing|baseball|tennis|cycling|swimming|\bcars\b|racing|drift|motorsport|karuta|athletics|\bsports?\b/.test(nameLower)) {
    explicitMatches.add('sports');
  }
  if (/\bband\b|\bidol\b|classical music|\brock\b|\bjazz\b|musical|\bmusic\b/.test(nameLower)) {
    explicitMatches.add('music');
  }
  if (/henshin|magical girl|mahou shoujo/.test(nameLower)) {
    explicitMatches.add('mahou-shoujo');
  }

  if (explicitMatches.size > 0) {
    return Array.from(explicitMatches, category => ({ category, weightMultiplier: 1.0 }));
  }

  const categoryMatches = new Set<AnimeCategory>();
  if (catLower === 'theme-action') categoryMatches.add('action');
  else if (catLower === 'theme-romance') categoryMatches.add('romance');
  else if (catLower === 'theme-comedy') categoryMatches.add('comedy');
  else if (catLower === 'theme-fantasy') categoryMatches.add('fantasy');
  else if (catLower === 'theme-sci-fi-mecha') categoryMatches.add('mecha');
  else if (catLower === 'theme-sci-fi' || catLower === 'setting-universe') categoryMatches.add('sci-fi');
  else if (catLower === 'theme-slice of life') categoryMatches.add('slice-of-life');
  else if (catLower === 'theme-game-sport') categoryMatches.add('sports');
  else if (catLower === 'theme-arts-music') categoryMatches.add('music');
  else if (catLower === 'setting-scene' && /space|cyberpunk|futuristic|sci-fi/.test(nameLower)) {
    categoryMatches.add('sci-fi');
  }

  return Array.from(categoryMatches, category => ({ category, weightMultiplier: 0.65 }));
}

/**
 * استنتاج أدق تصنيف من مصفوفة تصنيفات AniList/Jikan مع دعم أوزان الوسوم (أعلى 3 وسوم)
 * وتحويل تلقائي لنظام «كلاسيكي محدود» عند تفعيل categorySystem='legacy'.
 */
export function inferCategoryFromGenres(
  genres: string[] | null | undefined,
  hints: InferCategoryHints = {}
): AnimeCategory {
  const fallback = hints.fallback ?? 'misc';
  const normalized = normalizeAnimeGenres(genres);
  const genreSet = new Set<string>(normalized);

  if (genreSet.size === 0) {
    return inferCategoryFromText(
      `${hints.title || ''} ${hints.synopsis || ''}`,
      fallback,
      hints.categorySystem
    );
  }

  const priorityWinner = pickCategoryByPriority(genreSet, normalized, fallback);

  if (genreSet.size >= 2 && Array.isArray(hints.tags) && hints.tags.length > 0) {
    const tagContributions = new Map<string, number[]>();
    let anyTagMatched = false;

    for (const rawTag of hints.tags) {
      const tag: AniListTag | null =
        typeof rawTag === 'string'
          ? rawTag.trim()
            ? { name: rawTag.trim(), rank: null, category: null }
            : null
          : rawTag && typeof rawTag === 'object' && typeof rawTag.name === 'string' && rawTag.name.trim()
            ? {
                name: rawTag.name.trim(),
                rank: typeof rawTag.rank === 'number' && Number.isFinite(rawTag.rank) ? rawTag.rank : null,
                category: typeof rawTag.category === 'string' ? rawTag.category : null,
              }
            : null;
      if (!tag) continue;

      const matched = mapTagToCandidateCategories(tag).filter(m => genreSet.has(m.category));
      if (matched.length === 0) continue;

      const rankWeight =
        typeof tag.rank === 'number' ? Math.max(0, Math.min(100, tag.rank)) : 60;
      for (const entry of matched) {
        const perCat = (rankWeight * entry.weightMultiplier) / matched.length;
        let bucket = tagContributions.get(entry.category);
        if (!bucket) {
          bucket = [];
          tagContributions.set(entry.category, bucket);
        }
        bucket.push(perCat);
      }
      anyTagMatched = true;
    }

    if (anyTagMatched) {
      const scores = new Map<string, number>();
      const winnerIsProtectedPrimary = PROTECTED_PRIMARY_GENRES.has(priorityWinner);

      for (const g of genreSet) {
        const contribs = (tagContributions.get(g) || []).slice().sort((a, b) => b - a);
        let cappedTagBonus = 0;
        for (let i = 0; i < TOP_TAG_WEIGHTS.length && i < contribs.length; i++) {
          cappedTagBonus += contribs[i] * TOP_TAG_WEIGHTS[i];
        }

        const isWinner = g === priorityWinner;
        let base: number;
        let tagScale: number;
        if (isWinner) {
          base = 75;
          tagScale = 1.0;
        } else if (winnerIsProtectedPrimary && TONE_SECONDARY_GENRES.has(g)) {
          base = 10;
          tagScale = 0.55;
        } else if (winnerIsProtectedPrimary && SETTING_BACKDROP_GENRES.has(g)) {
          base = 15;
          tagScale = 0.5;
        } else {
          base = 25;
          tagScale = 1.0;
        }

        scores.set(g, base + cappedTagBonus * tagScale);
      }

      let bestCat = priorityWinner;
      let bestScore = scores.get(priorityWinner) ?? -1;
      for (const [cat, score] of scores.entries()) {
        if (score > bestScore) {
          bestScore = score;
          bestCat = cat as AnimeCategory;
        }
      }
      if (hints.categorySystem === 'legacy') {
        return coerceLegacyAssignable(bestCat, genres);
      }
      return bestCat;
    }
  }

  if (hints.categorySystem === 'legacy') {
    return coerceLegacyAssignable(priorityWinner, genres);
  }
  return priorityWinner;
}

export interface RecategorizeMetadataInput {
  anilistId?: number | null;
  genres: string[];
  tags?: ContentTagInput[];
  isAdult?: boolean;
  seasonYear?: number | null;
  description?: string | null;
  matchedTitle?: string | null;
}

export interface BlockedRecategorizeItem {
  animeId: number;
  anilistId: number | null;
  name: string;
  nameEn: string;
  reason: string;
  severity: ContentBlockSeverity;
  overridable: boolean;
}

export interface RecategorizeProposal {
  animeId: number;
  name: string;
  nameEn: string;
  imageUrl?: string | null;
  currentCategory: AnimeCategory;
  proposedCategory: AnimeCategory;
  genres: string[];
  source: 'anilist-genres' | 'metadata-text';
}

export interface BuildRecategorizeOptions {
  preserveCuratedBuckets?: boolean;
  contentFilterOverrides?: ContentFilterOverrides | null;
  categorySystem?: CategorySystem;
}

function resolveItemAnilistId(anime: AnimeItem, meta: RecategorizeMetadataInput): number | null {
  if (meta.anilistId != null && Number.isFinite(Number(meta.anilistId)) && Number(meta.anilistId) > 0) {
    return Math.trunc(Number(meta.anilistId));
  }
  if (anime.anilistId != null && Number.isFinite(Number(anime.anilistId)) && Number(anime.anilistId) > 0) {
    return Math.trunc(Number(anime.anilistId));
  }
  const primary = anime.seasonProgress?.find(
    sp => sp.includeInSeriesTotal !== false && sp.anilistId != null && sp.anilistId > 0
  );
  if (primary?.anilistId) return Math.trunc(primary.anilistId);
  const firstWithId = anime.seasonProgress?.find(sp => sp.anilistId != null && sp.anilistId > 0);
  return firstWithId?.anilistId ? Math.trunc(firstWithId.anilistId) : null;
}

/**
 * استخراج الأعمال المحظورة (صارم: isAdult/Hentai/Erotica، لطيف: Ecchi-dominant/Ecchi+Nudity، أو حظر يدوي)
 * لتنبيه المستخدم وتخطيها دون اقتراح أي تصنيف أو تعديل السجل.
 */
export function findBlockedRecategorizeItems(
  animeList: AnimeItem[],
  metadataById: Map<number, RecategorizeMetadataInput>,
  overrides?: ContentFilterOverrides | null
): BlockedRecategorizeItem[] {
  const blocked: BlockedRecategorizeItem[] = [];
  for (const anime of animeList) {
    if (anime.category === 'secret') continue;
    const meta = metadataById.get(anime.id);
    if (!meta) continue;
    const resolvedAnilistId = resolveItemAnilistId(anime, meta);
    const decision = evaluateContentBlock(
      {
        anilistId: resolvedAnilistId,
        isAdult: meta.isAdult,
        genres: meta.genres,
        tags: meta.tags,
        title: meta.matchedTitle || anime.nameEn,
        description: meta.description,
      },
      overrides
    );
    if (decision) {
      blocked.push({
        animeId: anime.id,
        anilistId: resolvedAnilistId,
        name: anime.name,
        nameEn: anime.nameEn,
        reason: decision.reason,
        severity: decision.severity,
        overridable: decision.severity !== 'hard' && resolvedAnilistId != null,
      });
    }
  }
  return blocked;
}

/**
 * توليد معاينة غير تدميرية لتغييرات التصنيف فقط.
 * - يتجاهل أعمال «طي الكتمان» (secret) دائماً.
 * - يتجاهل الأعمال المحظورة (صارماً أو لطيفاً أو يدوياً، مع احترام قائمة الاستثناءات للأعمال اللطيفة فقط).
 * - يحافظ على التصنيفات اليدوية المنسّقة (classic / heavy) افتراضياً.
 * - يقارن المقترح مع التصنيف الفعلي المعروض في النظام النشط لمنع الاقتراحات المكررة (action -> action).
 */
export function buildRecategorizeProposals(
  animeList: AnimeItem[],
  metadataById: Map<number, RecategorizeMetadataInput>,
  opts: BuildRecategorizeOptions = {}
): RecategorizeProposal[] {
  const preserveCuratedBuckets = opts.preserveCuratedBuckets !== false;
  const overrides = opts.contentFilterOverrides ?? null;
  const categorySystem: CategorySystem = opts.categorySystem === 'legacy' ? 'legacy' : 'expanded';
  const proposals: RecategorizeProposal[] = [];

  for (const anime of animeList) {
    if (anime.category === 'secret') continue;
    const meta = metadataById.get(anime.id);
    if (meta) {
      const resolvedAnilistId = resolveItemAnilistId(anime, meta);
      const decision = evaluateContentBlock(
        {
          anilistId: resolvedAnilistId,
          isAdult: meta.isAdult,
          genres: meta.genres,
          tags: meta.tags,
          title: meta.matchedTitle || anime.nameEn,
          description: meta.description,
        },
        overrides
      );
      if (decision !== null) continue;
    }

    const effectiveCurrent = getEffectiveDisplayCategory(anime, categorySystem);
    const effectiveCurrentSlug = normalizeCategorySlug(effectiveCurrent);
    if (
      preserveCuratedBuckets &&
      (anime.category === 'classic' ||
        anime.category === 'heavy' ||
        (categorySystem === 'legacy' &&
          (effectiveCurrentSlug === 'classic' || effectiveCurrentSlug === 'heavy')))
    ) {
      continue;
    }

    const hasGenres = Boolean(meta && Array.isArray(meta.genres) && meta.genres.length > 0);
    const rawProposed = hasGenres
      ? inferCategoryFromGenres(meta!.genres, {
          title: `${anime.name} ${anime.nameEn} ${meta?.matchedTitle || ''}`,
          synopsis: meta?.description || anime.synopsis,
          year: meta?.seasonYear ?? null,
          tags: meta?.tags ?? null,
          fallback: effectiveCurrent,
          categorySystem,
        })
      : inferCategoryFromText(
          `${anime.name} ${anime.nameEn} ${meta?.matchedTitle || ''} ${meta?.description || anime.synopsis || ''}`,
          effectiveCurrent,
          categorySystem
        );

    const proposedCategory =
      categorySystem === 'legacy'
        ? coerceLegacyAssignable(rawProposed, meta?.genres)
        : rawProposed;

    const proposedSlug = normalizeCategorySlug(proposedCategory);
    const isAllowedTarget =
      categorySystem === 'legacy'
        ? LEGACY_ASSIGNABLE_SET.has(proposedSlug)
        : isAssignableCategory(proposedCategory);
    if (!isAllowedTarget) continue;
    if (proposedSlug === effectiveCurrentSlug) continue;

    proposals.push({
      animeId: anime.id,
      name: anime.name,
      nameEn: anime.nameEn,
      imageUrl: anime.imageUrl ?? null,
      currentCategory: effectiveCurrent,
      proposedCategory,
      genres: hasGenres ? normalizeAnimeGenres(meta!.genres) : [],
      source: hasGenres ? 'anilist-genres' : 'metadata-text',
    });
  }

  return proposals;
}

function areGenreArraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * تطبيق تغييرات التصنيف المعتمدة وقائمة genres النظيفة فقط دون المساس بأي حقل آخر:
 * - في نظام 'legacy': يكتب legacyCategory فقط ويحافظ على item.category الموسّع سليماً.
 * - في نظام 'expanded': يكتب item.category.
 * - يحمي عناصر «طي الكتمان» (secret) دائماً.
 */
export function applyApprovedRecategorizations(
  animeList: AnimeItem[],
  approvedByAnimeId: Map<number, AnimeCategory>,
  genresByAnimeId?: Map<number, string[]>,
  opts: { categorySystem?: CategorySystem } = {}
): { items: AnimeItem[]; updatedCount: number; genresUpdatedCount: number; skippedSecretCount: number } {
  const categorySystem: CategorySystem = opts.categorySystem === 'legacy' ? 'legacy' : 'expanded';
  let updatedCount = 0;
  let genresUpdatedCount = 0;
  let skippedSecretCount = 0;

  const items = animeList.map(item => {
    const hasCatReq = approvedByAnimeId.has(item.id);
    const hasGenresReq = Boolean(genresByAnimeId && genresByAnimeId.has(item.id));
    if (!hasCatReq && !hasGenresReq) return item;

    if (item.category === 'secret') {
      if (hasCatReq) skippedSecretCount += 1;
      return item;
    }

    let nextCategory: AnimeCategory | undefined;
    let nextLegacyCategory: LegacyAnimeCategory | undefined;
    if (hasCatReq) {
      const requested = approvedByAnimeId.get(item.id);
      const requestedSlug = requested !== undefined ? normalizeCategorySlug(requested) : '';
      if (categorySystem === 'legacy') {
        if (requestedSlug && LEGACY_ASSIGNABLE_SET.has(requestedSlug)) {
          const effectiveLegacySlug = normalizeCategorySlug(getEffectiveDisplayCategory(item, 'legacy'));
          const savedLegacySlug = item.legacyCategory ? normalizeCategorySlug(item.legacyCategory) : '';
          if (requestedSlug !== effectiveLegacySlug && requestedSlug !== savedLegacySlug) {
            nextLegacyCategory = requestedSlug as LegacyAnimeCategory;
          }
        }
      } else if (
        requested !== undefined &&
        (isAssignableCategory(requested) || requestedSlug === 'misc')
      ) {
        const normalizedTarget = requestedSlug as AnimeCategory;
        if (normalizedTarget !== normalizeCategorySlug(item.category)) {
          nextCategory = normalizedTarget;
        }
      }
    }

    let nextGenres: string[] | undefined;
    if (hasGenresReq) {
      const cleanedIncoming = normalizeAnimeGenres(genresByAnimeId!.get(item.id));
      const cleanedExisting = normalizeAnimeGenres(item.genres);
      if (cleanedIncoming.length > 0 && !areGenreArraysEqual(cleanedIncoming, cleanedExisting)) {
        nextGenres = cleanedIncoming;
      }
    }

    if (!nextCategory && !nextLegacyCategory && !nextGenres) return item;
    if (nextCategory || nextLegacyCategory) updatedCount += 1;
    if (nextGenres) genresUpdatedCount += 1;

    return {
      ...item,
      ...(nextCategory ? { category: nextCategory } : {}),
      ...(nextLegacyCategory ? { legacyCategory: nextLegacyCategory } : {}),
      ...(nextGenres ? { genres: nextGenres } : {}),
    };
  });

  return { items, updatedCount, genresUpdatedCount, skippedSecretCount };
}
