import { translate, type Language, type TranslationKey } from './i18n';
/**
 * Pure season-analysis logic (no network calls, fully testable).
 * Traverses AniList sequel chains for a title
 * and classifies airing, upcoming, announced, hiatus, or finished status.
 */

export type AniListStatus = 'FINISHED' | 'RELEASING' | 'NOT_YET_RELEASED' | 'CANCELLED' | 'HIATUS';
export type AniListFormat =
  | 'TV'
  | 'TV_SHORT'
  | 'MOVIE'
  | 'SPECIAL'
  | 'OVA'
  | 'ONA'
  | 'MUSIC'
  | 'MANGA'
  | 'NOVEL'
  | 'ONE_SHOT';

export interface FuzzyDate {
  year: number | null;
  month: number | null;
  day: number | null;
}

export interface AniListNode {
  id: number;
  title: { romaji: string | null; english: string | null };
  format: AniListFormat | null;
  status: AniListStatus | null;
  startDate: FuzzyDate | null;
  episodes: number | null;
  duration?: number | null;
  nextAiringEpisode: { episode: number; airingAt: number } | null;
  siteUrl?: string | null;
  popularity?: number | null;
  synonyms?: string[] | null;
  /** undefined = relations not fetched yet (follow-up required) */
  relations?: { edges: Array<{ relationType: string; node: AniListNode }> } | null;
}

export type SeasonKind = 'airing' | 'upcoming' | 'announced' | 'hiatus' | 'finished' | 'not_found';

export interface DetectedSequelInfo {
  anilistId: number;
  title: string;
  episodes: number | null;
  status: AniListStatus | null;
  year: number | null;
  format: AniListFormat | null;
}

export interface SeasonInfo {
  kind: SeasonKind;
  /** Whether the status refers to the root entry itself */
  isSelf: boolean;
  /** Title of the relevant entry (current/upcoming season or film) */
  title: string | null;
  format: AniListFormat | null;
  /** Start date as YYYY, YYYY-MM, or YYYY-MM-DD */
  date: string | null;
  nextEpisode: number | null;
  /** Next episode airing timestamp (Unix seconds) */
  nextAiringAt: number | null;
  /** Count of sequels in the chain */
  sequelCount: number;
  /** Latest released entry in the chain (finished series) */
  latestTitle: string | null;
  latestDate: string | null;
  anilistId: number | null;
  matchedTitle: string | null;
  siteUrl: string | null;
  checkedAt: string;
  /** List of detected sequel entries */
  detectedSequels?: DetectedSequelInfo[];
  /** Root/season-1 episode count if available */
  rootEpisodes?: number | null;
  /** Root/season-1 title */
  rootTitle?: string | null;
}

const MAIN_FORMATS: AniListFormat[] = ['TV', 'TV_SHORT', 'ONA', 'MOVIE', 'OVA'];
/** Traverse specials because some chains connect through them (e.g. Dr. STONE) */
const TRAVERSE_FORMATS: AniListFormat[] = [...MAIN_FORMATS, 'SPECIAL'];

export function nodeTitle(n: Pick<AniListNode, 'title'> | null | undefined): string | null {
  if (!n) return null;
  return n.title.english || n.title.romaji || null;
}

export function fuzzyDateToString(d: FuzzyDate | null | undefined): string | null {
  if (!d || !d.year) return null;
  const mm = d.month ? String(d.month).padStart(2, '0') : null;
  const dd = d.day ? String(d.day).padStart(2, '0') : null;
  if (mm && dd) return `${d.year}-${mm}-${dd}`;
  if (mm) return `${d.year}-${mm}`;
  return String(d.year);
}

function dateSortKey(d: FuzzyDate | null | undefined): number {
  if (!d || !d.year) return Number.POSITIVE_INFINITY;
  return d.year * 10000 + (d.month || 12) * 100 + (d.day || 28);
}

/** Normalize title for matching: lowercase, strip symbols and parentheticals */
export function normalizeTitle(s: string | null | undefined): string {
  return (s || '')
    .toLowerCase()
    .replace(/×/g, ' x ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Strip parentheticals and tags that confuse search APIs like AniList
 * Example: "The Ramparts of Ice (Koori no Jouheki)" -> primary/alternate
 */
export function cleanSearchQuery(q: string): { primary: string; alternate?: string } {
  if (!q) return { primary: '' };
  const match = q.match(/\(([^)]+)\)/);
  const insideParen = match ? match[1].trim() : undefined;

  const withoutTags = q.replace(/\b(Sub|Dub|Subtitled|Dubbed|TV|Season \d+|S\d+)\b/gi, '');
  const stripped = withoutTags.replace(/\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, '').trim();

  const primary = stripped || withoutTags.trim() || q.trim();
  const alternate = insideParen && !/^(Sub|Dub|TV|Season \d+|S\d+)$/i.test(insideParen) ? insideParen : undefined;

  return { primary, alternate };
}

/**
 * Pick best search match: exact title match weighted by popularity,
 * otherwise the first main-format candidate.
 */
export function pickBestMatch(query: string, candidates: AniListNode[]): AniListNode | null {
  if (!candidates || candidates.length === 0) return null;
  const q = normalizeTitle(query);
  const { alternate } = cleanSearchQuery(query);
  const altQ = alternate ? normalizeTitle(alternate) : null;
  const isMain = (c: AniListNode) => !c.format || MAIN_FORMATS.includes(c.format);

  // Score = match quality * popularity
  if (q || altQ) {
    const scoreOf = (c: AniListNode): number => {
      const official = [c.title.english, c.title.romaji].map(normalizeTitle).filter(Boolean);
      const synonyms = (c.synonyms || []).map(normalizeTitle).filter(Boolean);
      let weight = 0;

      for (const target of [q, altQ].filter(Boolean) as string[]) {
        if (official.some(t => t === target)) weight = Math.max(weight, 3);
        else if (official.some(t => t.startsWith(target + ' '))) weight = Math.max(weight, 2);
        else if (synonyms.some(t => t === target)) weight = Math.max(weight, 1.5);
        else if ([...official, ...synonyms].some(t => t.includes(target))) weight = Math.max(weight, 1);
      }

      if (!isMain(c)) weight *= 0.5;
      return weight * Math.max(1, c.popularity || 1);
    };

    const officialExact = candidates.filter(c => {
      const titles = [c.title.english, c.title.romaji].map(normalizeTitle);
      return titles.some(t => t === q || (altQ && t === altQ));
    });

    const pool = officialExact.length > 0 ? officialExact : candidates;
    const scored = pool.map(c => ({ c, score: scoreOf(c) })).filter(x => x.score > 0);
    if (scored.length > 0) return scored.sort((a, b) => b.score - a.score)[0].c;
  }

  // 3) First main-format result in AniList order
  return candidates.find(isMain) || candidates[0];
}

/**
 * Collects SEQUEL nodes from root and reports unresolved IDs
 * whose relations have not been fetched yet.
 */
export function collectSequels(root: AniListNode): { sequels: AniListNode[]; unresolvedIds: number[] } {
  const seen = new Set<number>([root.id]);
  const sequels: AniListNode[] = [];
  const unresolved = new Set<number>();
  const stack: AniListNode[] = [root];

  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.relations === undefined) {
      if (node.id !== root.id) unresolved.add(node.id);
      continue;
    }
    for (const edge of node.relations?.edges || []) {
      if (edge.relationType !== 'SEQUEL') continue;
      const child = edge.node;
      if (!child || seen.has(child.id)) continue;
      if (child.format && !TRAVERSE_FORMATS.includes(child.format)) continue;
      seen.add(child.id);
      sequels.push(child);
      stack.push(child);
    }
  }
  return { sequels, unresolvedIds: [...unresolved] };
}

/** Merge newly fetched relations into the tree */
export function attachRelations(root: AniListNode, fetched: Map<number, AniListNode>): void {
  // Track object references rather than IDs: the same sequel may appear twice
  // (e.g. movie and TV routes pointing to the same next season)
  const visited = new Set<AniListNode>();
  const visit = (node: AniListNode, depth: number) => {
    if (visited.has(node) || depth > 60) return;
    visited.add(node);
    if (node.relations === undefined && fetched.has(node.id)) {
      node.relations = fetched.get(node.id)!.relations ?? null;
    }
    for (const edge of node.relations?.edges || []) {
      if (edge.relationType === 'SEQUEL' && edge.node) visit(edge.node, depth + 1);
    }
  };
  visit(root, 0);
}

export function analyzeSeasons(root: AniListNode | null, now: Date = new Date()): SeasonInfo {
  const checkedAt = now.toISOString();
  if (!root) {
    return {
      kind: 'not_found',
      isSelf: false,
      title: null,
      format: null,
      date: null,
      nextEpisode: null,
      nextAiringAt: null,
      sequelCount: 0,
      latestTitle: null,
      latestDate: null,
      anilistId: null,
      matchedTitle: null,
      siteUrl: null,
      checkedAt,
      detectedSequels: [],
      rootEpisodes: null,
      rootTitle: null,
    };
  }

  const { sequels } = collectSequels(root);
  const allChain = [root, ...sequels];
  // Specials are traversed for links; only reported if no main entries match
  const mainChain = allChain.filter(n => n === root || !n.format || MAIN_FORMATS.includes(n.format));
  const pickChain = (pred: (n: AniListNode) => boolean) => {
    const main = mainChain.filter(pred);
    return main.length > 0 ? main : allChain.filter(pred);
  };

  const detectedSequels: DetectedSequelInfo[] = sequels
    .filter(n => n && (!n.format || MAIN_FORMATS.includes(n.format)))
    .map(n => ({
      anilistId: n.id,
      title: nodeTitle(n) || `Season (${n.id})`,
      episodes: n.episodes ?? 12,
      status: n.status,
      year: n.startDate?.year ?? null,
      format: n.format,
    }));

  const base = {
    sequelCount: mainChain.length - 1,
    anilistId: root.id,
    matchedTitle: nodeTitle(root),
    siteUrl: root.siteUrl || null,
    checkedAt,
    detectedSequels,
    rootEpisodes: root.episodes ?? null,
    rootTitle: nodeTitle(root) ?? null,
  };

  const describe = (n: AniListNode, kind: SeasonKind): SeasonInfo => ({
    ...base,
    kind,
    isSelf: n.id === root.id,
    title: nodeTitle(n),
    format: n.format,
    date: fuzzyDateToString(n.startDate),
    nextEpisode: n.nextAiringEpisode?.episode ?? null,
    nextAiringAt: n.nextAiringEpisode?.airingAt ?? null,
    latestTitle: null,
    latestDate: null,
  });

  // 1) Currently airing (self or sequel)
  const airing = pickChain(n => n.status === 'RELEASING');
  if (airing.length > 0) {
    airing.sort((a, b) => dateSortKey(b.startDate) - dateSortKey(a.startDate));
    return describe(airing[0], 'airing');
  }

  // 2) Upcoming (dated at least to month) or announced
  const upcoming = pickChain(n => n.status === 'NOT_YET_RELEASED');
  if (upcoming.length > 0) {
    upcoming.sort((a, b) => dateSortKey(a.startDate) - dateSortKey(b.startDate));
    const next = upcoming[0];
    const hasDate = !!(next.startDate?.year && next.startDate?.month);
    return describe(next, hasDate ? 'upcoming' : 'announced');
  }

  // 3) On hiatus
  const hiatus = pickChain(n => n.status === 'HIATUS')[0];
  if (hiatus) return describe(hiatus, 'hiatus');

  // 4) Finished — report latest released entry
  const released = mainChain
    .filter(n => n.startDate?.year)
    .sort((a, b) => dateSortKey(b.startDate) - dateSortKey(a.startDate));
  const latest = released[0] || root;
  return {
    ...describe(root, 'finished'),
    latestTitle: nodeTitle(latest),
    latestDate: fuzzyDateToString(latest.startDate),
  };
}

/* ───────────── Localized display formatting ───────────── */


const MONTH_KEYS: readonly TranslationKey[] = [
  'seasons.month0',
  'seasons.month1',
  'seasons.month2',
  'seasons.month3',
  'seasons.month4',
  'seasons.month5',
  'seasons.month6',
  'seasons.month7',
  'seasons.month8',
  'seasons.month9',
  'seasons.month10',
  'seasons.month11',
];

const FORMAT_KEY_MAP: Record<string, TranslationKey> = {
  TV: 'seasons.fmtTV',
  TV_SHORT: 'seasons.fmtTV_SHORT',
  ONA: 'seasons.fmtONA',
  MOVIE: 'seasons.fmtMOVIE',
  OVA: 'seasons.fmtOVA',
  SPECIAL: 'seasons.fmtSPECIAL',
};

const KIND_KEY_MAP: Record<SeasonKind, TranslationKey> = {
  airing: 'seasons.kindAiring',
  upcoming: 'seasons.kindUpcoming',
  announced: 'seasons.kindAnnounced',
  hiatus: 'seasons.kindHiatus',
  finished: 'seasons.kindFinished',
  not_found: 'seasons.kindNotFound',
};

export function formatSeasonDate(date: string | null, lang: Language = 'ar'): string | null {
  if (!date) return null;
  const [y, m, d] = date.split('-').map(Number);
  if (!y) return null;
  if (!m) return `${y}`;
  const monthKey = MONTH_KEYS[m - 1];
  const monthLabel = monthKey ? translate(lang, monthKey) : String(m);
  if (!d) return `${monthLabel} ${y}`;
  return `${d} ${monthLabel} ${y}`;
}

export function formatArabicDate(date: string | null): string | null {
  return formatSeasonDate(date, 'ar');
}

export function getSeasonFormatLabel(format: string | null | undefined, lang: Language = 'ar'): string {
  const key = format ? FORMAT_KEY_MAP[format] : undefined;
  return translate(lang, key || 'seasons.fmtFallback');
}

export function getSeasonKindLabel(kind: SeasonKind, lang: Language = 'ar'): string {
  return translate(lang, KIND_KEY_MAP[kind]);
}

export const FORMAT_LABELS: Record<string, string> = {
  TV: translate('ar', 'seasons.fmtTV'),
  TV_SHORT: translate('ar', 'seasons.fmtTV_SHORT'),
  ONA: translate('ar', 'seasons.fmtONA'),
  MOVIE: translate('ar', 'seasons.fmtMOVIE'),
  OVA: translate('ar', 'seasons.fmtOVA'),
  SPECIAL: translate('ar', 'seasons.fmtSPECIAL'),
};

export const KIND_LABELS: Record<SeasonKind, string> = {
  airing: translate('ar', 'seasons.kindAiring'),
  upcoming: translate('ar', 'seasons.kindUpcoming'),
  announced: translate('ar', 'seasons.kindAnnounced'),
  hiatus: translate('ar', 'seasons.kindHiatus'),
  finished: translate('ar', 'seasons.kindFinished'),
  not_found: translate('ar', 'seasons.kindNotFound'),
};

/** Number of days until target date (negative = already passed) */
export function daysUntil(date: string | null, now: Date = new Date()): number | null {
  if (!date) return null;
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m) return null;
  const target = Date.UTC(y, m - 1, d || 1);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target - today) / 86400000);
}

/** Concise localized summary shown on cards and assistant replies */
export function describeSeasonInfo(
  info: SeasonInfo,
  now: Date = new Date(),
  lang: Language = 'ar'
): string {
  const fmt = getSeasonFormatLabel(info.format, lang);
  const what = info.isSelf
    ? translate(lang, 'seasons.selfLabel')
    : `${fmt}${info.title ? `: ${info.title}` : ''}`;
  switch (info.kind) {
    case 'airing': {
      if (info.nextEpisode && info.nextAiringAt) {
        const when = new Date(info.nextAiringAt * 1000);
        const d = when.toISOString().slice(0, 10);
        return translate(lang, 'seasons.descAiringEp', {
          what,
          ep: info.nextEpisode,
          date: formatSeasonDate(d, lang) || d,
        });
      }
      return translate(lang, 'seasons.descAiring', { what });
    }
    case 'upcoming': {
      const days = daysUntil(info.date, now);
      const tail =
        days !== null && days > 0
          ? translate(lang, 'seasons.descUpcomingDays', { days })
          : '';
      return translate(lang, 'seasons.descUpcoming', {
        what,
        date: formatSeasonDate(info.date, lang) || '',
        tail,
      });
    }
    case 'announced':
      return translate(lang, 'seasons.descAnnounced', {
        what,
        year: info.date
          ? translate(lang, 'seasons.descAnnouncedYear', { year: info.date.slice(0, 4) })
          : '',
      });
    case 'hiatus':
      return translate(lang, 'seasons.descHiatus', { what });
    case 'finished':
      return info.sequelCount > 0
        ? translate(lang, 'seasons.descFinishedLatest', {
            title: info.latestTitle || '-',
            year: info.latestDate ? ` (${info.latestDate.slice(0, 4)})` : '',
          })
        : translate(lang, 'seasons.descFinishedNone');
    default:
      return translate(lang, 'seasons.descNotFound');
  }
}

export function isNewsworthy(info: SeasonInfo | null | undefined): boolean {
  return !!info && (info.kind === 'airing' || info.kind === 'upcoming' || info.kind === 'announced' || info.kind === 'hiatus');
}
