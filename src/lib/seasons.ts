/**
 * منطق تحليل المواسم الجديدة (بدون أي اتصال بالشبكة — قابل للاختبار).
 * يأخذ بيانات AniList لعمل ما مع سلسلة الأجزاء اللاحقة (SEQUEL)
 * ويحدد: هل هناك موسم يُعرض الآن، موعد قادم، معلن قيد الإنتاج، متوقف، أو لا جديد.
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
  /** undefined = لم تُجلب العلاقات بعد (تحتاج طلب متابعة) */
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
  /** هل الحالة تخص العمل نفسه (وليس جزءاً لاحقاً)؟ */
  isSelf: boolean;
  /** عنوان الجزء المعني (الموسم/الفيلم القادم أو الحالي) */
  title: string | null;
  format: AniListFormat | null;
  /** تاريخ البدء بصيغة YYYY أو YYYY-MM أو YYYY-MM-DD */
  date: string | null;
  nextEpisode: number | null;
  /** وقت الحلقة القادمة (Unix seconds) */
  nextAiringAt: number | null;
  /** عدد الأجزاء اللاحقة الموجودة في السلسلة */
  sequelCount: number;
  /** آخر جزء صادر في السلسلة (للأعمال المكتملة) */
  latestTitle: string | null;
  latestDate: string | null;
  anilistId: number | null;
  matchedTitle: string | null;
  siteUrl: string | null;
  checkedAt: string;
  /** قائمة المواسم/الأجزاء اللاحقة المرصودة */
  detectedSequels?: DetectedSequelInfo[];
  /** عدد حلقات الموسم الأول / العمل الأصلي إن وجد */
  rootEpisodes?: number | null;
  /** عنوان الموسم الأول / العمل الأصلي */
  rootTitle?: string | null;
}

const MAIN_FORMATS: AniListFormat[] = ['TV', 'TV_SHORT', 'ONA', 'MOVIE', 'OVA'];
/** نمر عبر الحلقات الخاصة لأن بعض السلاسل تتصل من خلالها (مثل Dr. STONE) */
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

/** تنظيف العنوان للمقارنة: حروف صغيرة، بدون رموز أو سنة بين قوسين */
export function normalizeTitle(s: string | null | undefined): string {
  return (s || '')
    .toLowerCase()
    .replace(/×/g, ' x ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * تنظيف نصوص البحث لإزالة الأقواس واللواحق التي تعيق واجهات البحث مثل AniList
 * مثال: "The Ramparts of Ice (Koori no Jouheki)" -> primary: "The Ramparts of Ice", alternate: "Koori no Jouheki"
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
 * اختيار أفضل نتيجة بحث: تطابق كامل للعنوان (مع ترجيح الأكثر شعبية)،
 * وإلا أول نتيجة من النوع الرئيسي.
 */
export function pickBestMatch(query: string, candidates: AniListNode[]): AniListNode | null {
  if (!candidates || candidates.length === 0) return null;
  const q = normalizeTitle(query);
  const { alternate } = cleanSearchQuery(query);
  const altQ = alternate ? normalizeTitle(alternate) : null;
  const isMain = (c: AniListNode) => !c.format || MAIN_FORMATS.includes(c.format);

  // نقاط الترجيح: نوع التطابق × الشعبية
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

  // 3) أول نتيجة رئيسية حسب ترتيب AniList
  return candidates.find(isMain) || candidates[0];
}

/**
 * يجمع كل الأجزاء اللاحقة (SEQUEL) انطلاقاً من العمل، مع الإبلاغ عن العُقد
 * التي لم تُجلب علاقاتها بعد حتى يُكمل المستدعي الجلب.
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

/** يدمج بيانات علاقات جُلبت لاحقاً داخل الشجرة */
export function attachRelations(root: AniListNode, fetched: Map<number, AniListNode>): void {
  // نتتبع الكائنات وليس المعرّفات: نفس الجزء قد يظهر كنسختين في الشجرة
  // (مثل Demon Slayer: الفيلم والنسخة التلفزيونية كلاهما يؤديان لنفس الموسم)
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
  // الحلقات الخاصة تُستخدم للوصول فقط؛ لا نبلغ عنها إلا إذا لم يوجد غيرها
  const mainChain = allChain.filter(n => n === root || !n.format || MAIN_FORMATS.includes(n.format));
  const pickChain = (pred: (n: AniListNode) => boolean) => {
    const main = mainChain.filter(pred);
    return main.length > 0 ? main : allChain.filter(pred);
  };

  const detectedSequels: DetectedSequelInfo[] = sequels
    .filter(n => n && (!n.format || MAIN_FORMATS.includes(n.format)))
    .map(n => ({
      anilistId: n.id,
      title: nodeTitle(n) || `الموسم (${n.id})`,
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

  // 1) يُعرض الآن (العمل نفسه أو جزء لاحق)
  const airing = pickChain(n => n.status === 'RELEASING');
  if (airing.length > 0) {
    airing.sort((a, b) => dateSortKey(b.startDate) - dateSortKey(a.startDate));
    return describe(airing[0], 'airing');
  }

  // 2) قادم: بتاريخ محدد (شهر على الأقل) أو معلن فقط
  const upcoming = pickChain(n => n.status === 'NOT_YET_RELEASED');
  if (upcoming.length > 0) {
    upcoming.sort((a, b) => dateSortKey(a.startDate) - dateSortKey(b.startDate));
    const next = upcoming[0];
    const hasDate = !!(next.startDate?.year && next.startDate?.month);
    return describe(next, hasDate ? 'upcoming' : 'announced');
  }

  // 3) متوقف مؤقتاً
  const hiatus = pickChain(n => n.status === 'HIATUS')[0];
  if (hiatus) return describe(hiatus, 'hiatus');

  // 4) مكتمل — نذكر آخر جزء صادر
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

/* ───────────── تنسيق العرض بالعربية ───────────── */

const AR_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

export function formatArabicDate(date: string | null): string | null {
  if (!date) return null;
  const [y, m, d] = date.split('-').map(Number);
  if (!y) return null;
  if (!m) return `${y}`;
  if (!d) return `${AR_MONTHS[m - 1]} ${y}`;
  return `${d} ${AR_MONTHS[m - 1]} ${y}`;
}

export const FORMAT_LABELS: Record<string, string> = {
  TV: 'موسم',
  TV_SHORT: 'موسم قصير',
  ONA: 'موسم (ويب)',
  MOVIE: 'فيلم',
  OVA: 'أوفا',
  SPECIAL: 'حلقة خاصة',
};

export const KIND_LABELS: Record<SeasonKind, string> = {
  airing: 'يُعرض الآن',
  upcoming: 'موعد قادم',
  announced: 'معلن — قيد الإنتاج',
  hiatus: 'متوقف مؤقتاً',
  finished: 'مكتمل — لا جديد',
  not_found: 'لم يُعثر عليه',
};

/** عدد الأيام حتى تاريخ (سالب = مضى) */
export function daysUntil(date: string | null, now: Date = new Date()): number | null {
  if (!date) return null;
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m) return null;
  const target = Date.UTC(y, m - 1, d || 1);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target - today) / 86400000);
}

/** وصف مختصر بالعربية لعرضه في البطاقات والمساعد */
export function describeSeasonInfo(info: SeasonInfo, now: Date = new Date()): string {
  const fmt = (info.format && FORMAT_LABELS[info.format]) || 'جزء جديد';
  const what = info.isSelf ? 'العمل نفسه' : `${fmt}${info.title ? `: ${info.title}` : ''}`;
  switch (info.kind) {
    case 'airing': {
      if (info.nextEpisode && info.nextAiringAt) {
        const when = new Date(info.nextAiringAt * 1000);
        const d = when.toISOString().slice(0, 10);
        return `${what} — يُعرض الآن، الحلقة ${info.nextEpisode} في ${formatArabicDate(d)}`;
      }
      return `${what} — يُعرض الآن`;
    }
    case 'upcoming': {
      const days = daysUntil(info.date, now);
      const tail = days !== null && days > 0 ? ` (بعد ${days} يوم)` : '';
      return `${what} — يبدأ ${formatArabicDate(info.date)}${tail}`;
    }
    case 'announced':
      return `${what} — معلن${info.date ? ` لعام ${info.date.slice(0, 4)}` : ''}، بدون موعد محدد`;
    case 'hiatus':
      return `${what} — متوقف مؤقتاً`;
    case 'finished':
      return info.sequelCount > 0
        ? `مكتمل — آخر جزء: ${info.latestTitle || '-'}${info.latestDate ? ` (${info.latestDate.slice(0, 4)})` : ''}`
        : 'مكتمل — لا يوجد موسم جديد معلن';
    default:
      return 'لم يُعثر على العمل في قاعدة AniList';
  }
}

export function isNewsworthy(info: SeasonInfo | null | undefined): boolean {
  return !!info && (info.kind === 'airing' || info.kind === 'upcoming' || info.kind === 'announced' || info.kind === 'hiatus');
}
