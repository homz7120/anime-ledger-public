/**
 * فلتر ذكي ومشترك (Pure, Zero-DOM) لحجب محتوى البالغين والأعمال المصنفة Hentai / Erotica / R18
 * أو الأعمال التي يطغى عليها تصنيف Ecchi، مع عدم حجب وسم Nudity المنفرد للأعمال الجادة،
 * ودعم استثناءات/حظر يدوي عبر معرّف AniList لا تتجاوز الحظر الصارم أبداً.
 */

export type ContentTagInput =
  | string
  | { name?: string | null; rank?: number | null; category?: string | null };

export type ContentBlockSeverity = 'hard' | 'soft' | 'user-blocklist';

export interface ContentBlockDecision {
  reason: string;
  severity: ContentBlockSeverity;
}

export interface ContentFilterOverrides {
  allowlist?: readonly number[] | ReadonlySet<number> | null;
  blocklist?: readonly number[] | ReadonlySet<number> | null;
}

export interface ContentFilterInput {
  anilistId?: number | null;
  isAdult?: boolean | null;
  genres?: Array<string | { name?: string | null }> | null;
  explicitGenres?: Array<string | { name?: string | null }> | null;
  tags?: ContentTagInput[] | null;
  rating?: string | null;
  ageRating?: string | null;
  ageRatingGuide?: string | null;
  nsfw?: boolean | null;
  title?: string | null;
  description?: string | null;
}

const STRONG_PRIMARY_GENRES = new Set([
  'action',
  'romance',
  'drama',
  'psychological',
  'sci-fi',
  'fantasy',
  'mystery',
  'sports',
  'thriller',
  'horror',
  'adventure',
  'supernatural',
  'mecha',
  'music',
  'mahou-shoujo',
]);

const SERIOUS_PRIMARY_GENRES = new Set([
  'action',
  'psychological',
  'sci-fi',
  'drama',
  'mystery',
  'thriller',
  'horror',
  'sports',
  'mecha',
]);

const GENRE_FILTER_ALIASES: Record<string, string> = {
  'science-fiction': 'sci-fi',
  scifi: 'sci-fi',
  'mahou shoujo': 'mahou-shoujo',
  'magical-girl': 'mahou-shoujo',
  'magical-girls': 'mahou-shoujo',
  suspense: 'thriller',
  'slice of life': 'slice-of-life',
  slice_of_life: 'slice-of-life',
};

export function normalizeAnilistId(val: unknown): number | null {
  const n = Math.trunc(Number(val));
  if (Number.isFinite(n) && n > 0 && n < 10_000_000) return n;
  return null;
}

export function toOverrideIdArray(
  list: readonly number[] | ReadonlySet<number> | null | undefined
): number[] {
  if (!list) return [];
  const seen = new Set<number>();
  for (const raw of list) {
    const id = normalizeAnilistId(raw);
    if (id != null) seen.add(id);
  }
  return Array.from(seen).sort((a, b) => a - b);
}

function hasOverrideId(
  list: readonly number[] | ReadonlySet<number> | null | undefined,
  id: number | null
): boolean {
  if (id == null || !list) return false;
  if (list instanceof Set) return list.has(id);
  if (Array.isArray(list)) return list.includes(id);
  return false;
}

function extractEntryName(entry: unknown): string {
  if (typeof entry === 'string') return entry;
  if (entry && typeof entry === 'object' && typeof (entry as { name?: unknown }).name === 'string') {
    return (entry as { name: string }).name;
  }
  return '';
}

function extractEntryRank(entry: unknown): number | null {
  if (entry && typeof entry === 'object' && typeof (entry as { rank?: unknown }).rank === 'number') {
    const r = (entry as { rank: number }).rank;
    return Number.isFinite(r) ? r : null;
  }
  return null;
}

function normalizeFilterGenre(raw: string): string {
  const lower = raw.toLowerCase().trim();
  if (!lower) return '';
  if (GENRE_FILTER_ALIASES[lower]) return GENRE_FILTER_ALIASES[lower];
  const slug = lower.replace(/[\s_]+/g, '-').replace(/-+/g, '-');
  return GENRE_FILTER_ALIASES[slug] || slug;
}

function findHardBlockedLabel(
  entries: Array<string | { name?: string | null }> | null | undefined
): string | null {
  if (!Array.isArray(entries)) return null;
  for (const entry of entries) {
    const lower = extractEntryName(entry).toLowerCase().trim();
    if (!lower) continue;
    if (lower.includes('hentai')) return 'Hentai';
    if (lower.includes('erotica')) return 'Erotica';
  }
  return null;
}

function hasEcchiEntry(entries: Array<string | { name?: string | null }> | null | undefined): boolean {
  if (!Array.isArray(entries)) return false;
  return entries.some(entry => extractEntryName(entry).toLowerCase().trim().includes('ecchi'));
}

/**
 * يقيّم حالة حجب المحتوى بدرجاته الثلاث:
 * - hard: حجب صارم غير قابل للاستثناء (isAdult / nsfw / Hentai / Erotica / R18 / Rx)
 * - user-blocklist: حظر يدوي دائم اختاره المستخدم بمعرّف AniList
 * - soft: حجب لطيف قابل للاستثناء (Ecchi-dominant / Ecchi+Nudity / Sexual Content / Borderline H)
 */
export function evaluateContentBlock(
  input: ContentFilterInput | null | undefined,
  overrides?: ContentFilterOverrides | null
): ContentBlockDecision | null {
  if (!input || typeof input !== 'object') return null;

  // Phase A — Hard blocks (NEVER overridable by allowlist)
  if (input.isAdult === true) return { reason: 'isAdult', severity: 'hard' };
  if (input.nsfw === true) return { reason: 'nsfw', severity: 'hard' };

  const hardReason =
    findHardBlockedLabel(input.genres) ||
    findHardBlockedLabel(input.explicitGenres) ||
    findHardBlockedLabel(input.tags);
  if (hardReason) return { reason: hardReason, severity: 'hard' };

  const ageRating = String(input.ageRating || '').toUpperCase().trim();
  const rating = String(input.rating || '').trim();
  if (ageRating === 'R18' || ageRating === 'RX' || /^rx\b|hentai|erotica/i.test(rating)) {
    return { reason: 'R18/Rx', severity: 'hard' };
  }

  const guide = String(input.ageRatingGuide || '').trim();
  if (guide && /hentai|erotica/i.test(guide)) {
    return { reason: 'ageRatingGuide', severity: 'hard' };
  }

  const text = `${input.title || ''} ${input.description || ''}`;
  if (text.trim() && /\b(r-?18|hentai|erotica)\b/i.test(text)) {
    return { reason: 'title/description', severity: 'hard' };
  }

  const aid = normalizeAnilistId(input.anilistId);

  // Phase B — User Blocklist (always overrides allowlist)
  if (hasOverrideId(overrides?.blocklist, aid)) {
    return { reason: 'حظر يدوي', severity: 'user-blocklist' };
  }

  // Phase C — User Allowlist (bypasses soft blocks ONLY, never Phase A)
  if (hasOverrideId(overrides?.allowlist, aid)) {
    return null;
  }

  // Phase D — Soft blocks
  const normalizedGenres = Array.isArray(input.genres)
    ? input.genres.map(g => normalizeFilterGenre(extractEntryName(g))).filter(Boolean)
    : [];
  const hasStrongPrimaryGenre = normalizedGenres.some(g => STRONG_PRIMARY_GENRES.has(g));
  const hasSeriousPrimaryGenre = normalizedGenres.some(g => SERIOUS_PRIMARY_GENRES.has(g));
  const hasEcchiGenre =
    hasEcchiEntry(input.genres) || hasEcchiEntry(input.explicitGenres);

  let hasUnrankedEcchiTag = false;
  let maxEcchiTagRank: number | null = null;
  let maxNudityTagRank: number | null = null;

  if (Array.isArray(input.tags)) {
    for (const tag of input.tags) {
      const lower = extractEntryName(tag).toLowerCase().trim();
      if (!lower) continue;
      const rank = extractEntryRank(tag);
      if (lower.includes('sexual content') || lower.includes('borderline h')) {
        if (rank == null || rank >= 75) {
          return { reason: 'Sexual Content', severity: 'soft' };
        }
      }
      if (lower.includes('nudity')) {
        if (typeof rank === 'number' && (maxNudityTagRank == null || rank > maxNudityTagRank)) {
          maxNudityTagRank = rank;
        }
      }
      if (lower.includes('ecchi')) {
        if (typeof rank === 'number') {
          if (maxEcchiTagRank == null || rank > maxEcchiTagRank) {
            maxEcchiTagRank = rank;
          }
        } else {
          hasUnrankedEcchiTag = true;
        }
      }
    }
  }

  const hasEcchiOrientation =
    hasEcchiGenre || hasUnrankedEcchiTag || maxEcchiTagRank != null;

  if (maxEcchiTagRank != null && maxEcchiTagRank >= 75) {
    return { reason: 'Ecchi', severity: 'soft' };
  }

  if (
    maxNudityTagRank != null &&
    maxNudityTagRank >= 65 &&
    hasEcchiOrientation &&
    !hasSeriousPrimaryGenre
  ) {
    return { reason: 'Ecchi/Nudity', severity: 'soft' };
  }

  if ((hasEcchiGenre || hasUnrankedEcchiTag) && !hasStrongPrimaryGenre) {
    return { reason: 'Ecchi', severity: 'soft' };
  }

  if (guide && /ecchi|nudity/i.test(guide) && !hasStrongPrimaryGenre) {
    return { reason: 'ageRatingGuide', severity: 'soft' };
  }

  return null;
}

/**
 * يعيد سبب الحجب إذا كان العمل محظوراً (صارماً أو يدوياً أو لطيفاً)، أو null إذا كان مسموحاً.
 */
export function getBlockedAdultReason(
  input: ContentFilterInput | null | undefined,
  overrides?: ContentFilterOverrides | null
): string | null {
  return evaluateContentBlock(input, overrides)?.reason ?? null;
}

export function isBlockedAdultContent(
  input: ContentFilterInput | null | undefined,
  overrides?: ContentFilterOverrides | null
): boolean {
  return evaluateContentBlock(input, overrides) !== null;
}
